const jwt = require('jsonwebtoken');
const User = require('../../features/user/user-model');

/**
 * User Authentication Middleware
 * Verifies JWT access token. On expiry, returns 401 with tokenExpired:true
 * so the client can automatically call /auth/refresh-token.
 */
const userAuthMiddleware = async (req, res, next) => {
    const token = req.header('Authorization');

    if (!token || !token.startsWith('Bearer ')) {
        return res.status(401).json({ success: false, message: 'Your session has expired. Please sign in again.' });
    }

    const jwtToken = token.replace('Bearer ', '').trim();

    if (!jwtToken || jwtToken === 'null' || jwtToken === 'undefined') {
        return res.status(401).json({ success: false, message: 'Your session has expired. Please sign in again.' });
    }

    try {
        const decoded = jwt.verify(jwtToken, process.env.JWT_SECRET, { algorithms: ['HS256'] });

        const user = await User.findById(decoded.id)
            .select('-password')
            .select('+couponsUsed +customDiscount');

        if (!user) {
            return res.status(401).json({ success: false, message: "We couldn't find an account with those details." });
        }

        // Dynamic Token Invalidation/Revocation check
        let isSessionValid = true; // Default to true if JWT is valid

        if (user.refreshTokens && user.refreshTokens.length > 0) {
            const activeSessions = user.refreshTokens.filter(t => t.isValid && t.expiresAt > new Date());
            if (activeSessions.length === 0) {
                isSessionValid = false; // Revoked if all sessions are invalid/expired
            }
        }

        if (!isSessionValid) {
            return res.status(401).json({
                success: false,
                tokenExpired: true,
                message: 'Your session has expired. Please sign in again.'
            });
        }

        if (user.role !== 'customer') {
            return res.status(403).json({ success: false, message: "You don't have permission to perform this action." });
        }

        if (user.isSuspended) {
            return res.status(403).json({ success: false, message: 'Your account is currently unavailable. Please contact support.' });
        }

        req.user   = user;
        req.token  = jwtToken;
        req.userID = user._id;
        req.role   = user.role;
        next();

    } catch (error) {
        if (error.name === 'TokenExpiredError') {
            // Signal client to use refresh token
            return res.status(401).json({
                success: false,
                tokenExpired: true,
                message: 'Your session has expired. Please sign in again.'
            });
        }
        return res.status(401).json({ success: false, message: 'Your session has expired. Please sign in again.' });
    }
};

const firstBookingCheckMiddleware = (req, res, next) => {
    if (req.user.firstBookingUsed) {
        return res.status(403).json({ success: false, message: 'First booking discount already used.' });
    }
    next();
};

const discountAccessMiddleware = (req, res, next) => {
    if (req.user.customDiscount <= 0) {
        return res.status(403).json({ success: false, message: 'No active discount available.' });
    }
    next();
};

module.exports = { userAuthMiddleware, firstBookingCheckMiddleware, discountAccessMiddleware };