import React, { useState, useCallback, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../../context/auth';
import {
  Mail,
  Lock,
  ArrowRight,
  Eye,
  EyeOff,
  User,
  Zap,
  Shield,
  Award,
  Sparkles,
  HeadphonesIcon,
  CheckCircle,
  Activity,
  ArrowLeft
} from 'lucide-react';
import { login, firebaseLogin } from '../../../services/AuthService';
import { signInWithPopup, signInWithRedirect, getRedirectResult, GoogleAuthProvider } from "firebase/auth";
import { auth } from "../../../../firebase";
import Processing from '../../../components/ui/Processing';
import { APP_TARGET, isAdminTarget, isCustomerTarget, isNativePlatform, isProviderTarget, isRoleAllowedInAppTarget, isWebTarget } from '../../../config/appTarget';
import { resolveBrandingForTarget } from '../../../utils/remoteConfigCache';

// ─── Static sub-components (defined OUTSIDE to avoid remount) ──────────────

const inputCls =
  'w-full px-4 py-3 border border-gray-300 rounded-lg text-secondary bg-background placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary transition-colors text-sm';

const Field = ({ label, children }) => (
  <div className="flex flex-col gap-1 w-full">
    <label className="text-xs font-semibold text-secondary uppercase tracking-wide">{label}</label>
    {children}
  </div>
);

const Section = ({ title, icon: Icon, accent = false, children }) => (
  <div className={`rounded-xl border p-5 space-y-4 ${accent ? 'border-accent/20 bg-accent/5' : 'border-gray-200 bg-background'}`}>
    <div className="flex items-center gap-2 pb-2 border-b border-gray-100">
      {Icon && <Icon className={`w-4 h-4 ${accent ? 'text-accent' : 'text-primary'}`} />}
      <span className="text-sm font-bold text-secondary">{title}</span>
    </div>
    {children}
  </div>
);


const BenefitsSection = ({ systemSettings = {} }) => (
  <div className="space-y-6">
    <div className="text-center flex flex-col items-center">
      <div className="inline-flex items-center gap-2 px-3 py-1.5 bg-primary/10 rounded-full mb-4 mt-6">
        <Sparkles className="w-3.5 h-3.5 text-primary" />
        <span className="text-xs font-bold text-primary">Welcome Back to {systemSettings.companyName || "Raj Electrical Services"}</span>
      </div>
      <h2 className="text-4xl font-bold text-secondary leading-tight">
        Login to <span className="text-primary">{systemSettings.companyName || "Raj Electrical Services"}</span>
      </h2>
      <p className="mt-3 text-sm text-gray-500 leading-relaxed max-w-sm mx-auto">
        Access your dashboard, manage bookings, and stay connected with our premium services.
      </p>
    </div>

    <div className="grid grid-cols-2 gap-3">
      {[
        { icon: Zap, title: 'Instant Access', desc: 'Secure login', color: 'primary' },
        { icon: Shield, title: 'Safe & Secure', desc: 'Encrypted data', color: 'accent' },
        { icon: Activity, title: 'Real-time Updates', desc: 'Stay notified', color: 'primary' },
        { icon: HeadphonesIcon, title: 'Support', desc: '24/7 Assistance', color: 'accent' },
      ].map(({ icon: Icon, title, desc, color }) => (
        <div
          key={title}
          className={`rounded-xl border p-4 transition-all hover:shadow-sm ${color === 'primary'
            ? 'border-primary/20 bg-primary/5 hover:border-primary/40'
            : 'border-accent/20 bg-accent/5 hover:border-accent/40'
            }`}
        >
          <div
            className={`w-8 h-8 rounded-lg flex items-center justify-center mb-2 ${color === 'primary' ? 'bg-primary/15' : 'bg-accent/15'
              }`}
          >
            <Icon className={`w-4 h-4 ${color === 'primary' ? 'text-primary' : 'text-accent'}`} />
          </div>
          <p className="text-sm font-bold text-secondary">{title}</p>
          <p className="text-xs text-gray-500 mt-0.5">{desc}</p>
        </div>
      ))}
    </div>

    <div className="bg-background border border-gray-200 rounded-xl p-5">
      <h3 className="text-sm font-bold text-secondary mb-3 flex items-center gap-2">
        <Award className="w-4 h-4 text-primary" /> Premium Benefits
      </h3>
      <div className="space-y-2.5">
        {[
          'Manage service bookings with one click',
          'Safe & secure payment tracking',
          'Verified professionals at your doorstep',
        ].map((text) => (
          <div key={text} className="flex items-start gap-2">
            <CheckCircle className="w-4 h-4 text-primary mt-0.5 flex-shrink-0" />
            <span className="text-xs text-secondary/70">{text}</span>
          </div>
        ))}
      </div>
    </div>
  </div>
);

const LoginPage = () => {
  const navigate = useNavigate();
  const { loginUser, showToast, isAuthenticated, role, user, systemSettings = {}, remoteConfig } = useAuth();
  const isNativeRoleApp = isNativePlatform() || isCustomerTarget || isProviderTarget || isAdminTarget;
  const resolvedBrand = resolveBrandingForTarget(remoteConfig, APP_TARGET);
  const urlSearchParams = new URLSearchParams(window.location.search);
  const nativeAppParam = urlSearchParams.get('nativeApp');
  const isNativeOAuthBridge = Boolean(isWebTarget && (nativeAppParam === 'customer' || nativeAppParam === 'provider'));

  const [formData, setFormData] = useState({
    email: '',
    password: ''
  });
  const [rememberMe, setRememberMe] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);



  useEffect(() => {
    // Do not redirect away if this tab is acting as the Chrome Custom Tab OAuth bridge for a native APK
    if (isNativeOAuthBridge) return;
    if (isAuthenticated) {
      if (!isRoleAllowedInAppTarget(role)) {
        navigate('/unauthorized', { replace: true });
        return;
      }
      if (role === 'admin' || user?.isAdmin) {
        navigate('/admin/dashboard', { replace: true });
      } else if (role === 'provider') {
        if (user?.profileComplete === false) {
          navigate('/register-provider', { replace: true });
        } else if (user?.approved === false) {
          navigate('/provider/profile', { replace: true });
        } else {
          navigate(user?.testPassed ? '/provider/dashboard' : '/provider/test', { replace: true });
        }
      } else {
        navigate('/customer/services', { replace: true });
      }
    }
  }, [isAuthenticated, isNativeOAuthBridge, role, user, navigate]);

  useEffect(() => {
    const completeFirebaseSignIn = async (firebaseToken) => {
      const urlParams = new URLSearchParams(window.location.search);
      const nativeAppTarget = urlParams.get('nativeApp');
      if (isWebTarget && (nativeAppTarget === 'customer' || nativeAppTarget === 'provider')) {
        const scheme = nativeAppTarget === 'provider' ? 'com.rajelectrical.provider' : 'com.rajelectrical.customer';
        window.location.href = `${scheme}://auth-callback?firebaseToken=${encodeURIComponent(firebaseToken)}`;
        return;
      }

      const response = await firebaseLogin({ firebaseToken, role: isProviderTarget ? 'provider' : 'customer', appTarget: APP_TARGET });
      const data = response.data;
      if (data.token && data.user) {
        const ok = await loginUser(data.token, data.user.role, data.user, data.refreshToken);
        if (ok) {
          showToast('Welcome back.', 'success');
        }
      }
    };

    const handleRedirectResult = async () => {
      try {
        const result = await getRedirectResult(auth);
        if (result) {
          setIsLoading(true);
          sessionStorage.removeItem('raj_auto_google_started');
          const firebaseToken = await result.user.getIdToken();
          await completeFirebaseSignIn(firebaseToken);
          return;
        }

        // If launched from native Android app with autoGoogle=1, start Google redirect immediately
        const params = new URLSearchParams(window.location.search);
        if (
          isNativeOAuthBridge &&
          params.get('autoGoogle') === '1' &&
          !sessionStorage.getItem('raj_auto_google_started')
        ) {
          sessionStorage.setItem('raj_auto_google_started', '1');
          setIsLoading(true);
          const provider = new GoogleAuthProvider();
          provider.setCustomParameters({ prompt: 'select_account' });
          await signInWithRedirect(auth, provider);
          return;
        }
      } catch (err) {
        console.error("Redirect login error:", err);
        sessionStorage.removeItem('raj_auto_google_started');
        const urlParams = new URLSearchParams(window.location.search);
        const nativeAppTarget = urlParams.get('nativeApp');
        if (isWebTarget && (nativeAppTarget === 'customer' || nativeAppTarget === 'provider')) {
          const scheme = nativeAppTarget === 'provider' ? 'com.rajelectrical.provider' : 'com.rajelectrical.customer';
          const errMsg = err.response?.data?.message || err.message || 'Google sign-in failed.';
          window.location.href = `${scheme}://auth-callback?authError=${encodeURIComponent(errMsg)}`;
          return;
        }
        const msg = err.code === 'auth/missing-or-invalid-nonce' || /missing initial state/i.test(err.message || '')
          ? 'Browser session expired during redirect. Please tap Continue with Google again.'
          : (err.response?.data?.message || 'Unable to complete Google sign-in. Please try again.');
        showToast(msg, 'error');
      } finally {
        setIsLoading(false);
      }
    };

    const handleNativeGoogleToken = async (event) => {
      const { firebaseToken, authError } = event?.detail || {};
      if (authError) {
        showToast(authError, 'error');
        setIsLoading(false);
        return;
      }
      if (!firebaseToken) return;
      try {
        setIsLoading(true);
        await completeFirebaseSignIn(firebaseToken);
      } catch (err) {
        showToast(err.response?.data?.message || 'Unable to sign in with Google right now.', 'error');
      } finally {
        setIsLoading(false);
      }
    };

    handleRedirectResult();
    window.addEventListener('raj:native-google-token', handleNativeGoogleToken);
    return () => {
      window.removeEventListener('raj:native-google-token', handleNativeGoogleToken);
    };
  }, [loginUser, showToast, isNativeOAuthBridge]);

  const handleChange = useCallback((e) => {
    const { name, value } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: value
    }));
  }, []);

  const togglePasswordVisibility = useCallback(() => {
    setShowPassword(prev => !prev);
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsLoading(true);

    try {
      const response = await login({ ...formData, appTarget: APP_TARGET });
      const data = response.data;

      if (data.token && data.user) {
        const userRole = data.user.role || 'customer';
        if (!isRoleAllowedInAppTarget(userRole)) {
          showToast(
            isCustomerTarget
              ? 'This app is for customers only. Please use the Provider App to access your provider account.'
              : 'This app is for service providers only. Please use the Customer App to access your customer account.',
            'error'
          );
          return;
        }
        const ok = await loginUser(data.token, userRole, data.user, data.refreshToken, rememberMe);
        if (ok) {
          showToast('Welcome back.', 'success');
        }
      } else {
        throw new Error('The email/phone or password you entered is incorrect.');
      }
    } catch (err) {
      const errorData = err.response?.data;
      const errorMsg = errorData?.message || 'The email/phone or password you entered is incorrect.';
      showToast(errorMsg, 'error');
    } finally {
      setIsLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    try {
      setIsLoading(true);

      // Inside Capacitor Android WebView, Google OAuth blocks embedded WebViews (disallowed_useragent)
      // and redirects cannot return cleanly from firebaseapp.com. Use Chrome Custom Tab + app deep-link callback.
      if (isNativePlatform()) {
        const { Browser } = await import('@capacitor/browser');
        const webOrigin = 'https://rajelectricalservices.vercel.app';
        await Browser.open({
          url: `${webOrigin}/login?nativeApp=${encodeURIComponent(APP_TARGET)}&autoGoogle=1`,
          presentationStyle: 'popover'
        });
        setIsLoading(false);
        return;
      }

      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      const isStandalonePwa = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
      if (isStandalonePwa || isNativeOAuthBridge) {
        await signInWithRedirect(auth, provider);
        return;
      }
      try {
        const result = await signInWithPopup(auth, provider);
        const firebaseToken = await result.user.getIdToken();

        const urlParams = new URLSearchParams(window.location.search);
        const nativeAppTarget = urlParams.get('nativeApp');
        if (isWebTarget && (nativeAppTarget === 'customer' || nativeAppTarget === 'provider')) {
          const scheme = nativeAppTarget === 'provider' ? 'com.rajelectrical.provider' : 'com.rajelectrical.customer';
          window.location.href = `${scheme}://auth-callback?firebaseToken=${encodeURIComponent(firebaseToken)}`;
          return;
        }

        const response = await firebaseLogin({ firebaseToken, role: isProviderTarget ? 'provider' : 'customer', appTarget: APP_TARGET });
        const data = response.data;

        if (data.token && data.user) {
          const ok = await loginUser(data.token, data.user.role, data.user, data.refreshToken);
          if (ok) {
            showToast('Welcome back.', 'success');
          }
        }
      } catch (popupErr) {
        if (
          popupErr.code === 'auth/popup-blocked' ||
          popupErr.code === 'auth/operation-not-supported-in-this-environment' ||
          popupErr.message?.includes('popup-blocked')
        ) {
          showToast('Popup blocked. Redirecting to Google sign-in...', 'info');
          await signInWithRedirect(auth, provider);
        } else {
          throw popupErr;
        }
      }
    } catch (err) {
      console.error(err);
      const msg =
        err.response?.data?.message ||
        (err.code === 'auth/popup-closed-by-user'
          ? 'Google sign-in was cancelled.'
          : err.code === 'auth/cancelled-popup-request'
            ? 'Google sign-in request was cancelled.'
            : err.code === 'auth/unauthorized-domain'
              ? 'This domain is not authorized for Google Sign-In in Firebase Console.'
              : 'Unable to sign in with Google right now. Please try again.');
      showToast(msg, 'error');
    } finally {
      setIsLoading(false);
    }
  };



  return (
    <div className={`min-h-screen bg-gray-50 px-4 flex items-center ${isNativeRoleApp ? 'pt-[calc(1.5rem+env(safe-area-inset-top,0px))] pb-[calc(2rem+env(safe-area-inset-bottom,0px))]' : 'pt-20 pb-14'}`}>
      <div className="max-w-7xl mx-auto w-full">

        {/* Mobile / Native Branded Header */}
        <div className={`${isNativeRoleApp ? 'text-center mb-6' : 'lg:hidden text-center mb-6'}`}>
          {isNativeRoleApp && (resolvedBrand.logo || resolvedBrand.icon) && (
            <img
              src={resolvedBrand.logo || resolvedBrand.icon}
              alt={resolvedBrand.appName}
              className="w-16 h-16 mx-auto mb-3 rounded-2xl object-contain bg-white border border-gray-200 p-1.5 shadow-sm"
            />
          )}
          <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-primary/10 rounded-full mb-3">
            <Sparkles className="w-3.5 h-3.5 text-primary" />
            <span className="text-xs font-bold text-primary">
              {isProviderTarget ? 'Provider Login' : isCustomerTarget ? 'Customer Login' : 'Secure Access'}
            </span>
          </div>
          <h1 className="text-2xl font-bold text-secondary leading-tight">
            {isNativeRoleApp ? (
              <span className="text-primary">{resolvedBrand.appName}</span>
            ) : (
              <>Login to <span className="text-primary">{systemSettings.companyName || "Raj Electrical Services"}</span></>
            )}
          </h1>
        </div>

        <div className={isNativeRoleApp ? 'max-w-md mx-auto w-full' : 'lg:flex lg:flex-row lg:gap-14 lg:items-center'}>
          {/* Left: Benefits - Visible on desktop website only */}
          {!isNativeRoleApp && (
            <div className="hidden lg:block lg:flex-1">
              <BenefitsSection systemSettings={systemSettings} />
            </div>
          )}

          {/* Right: Login Card */}
          <div className="w-full lg:flex-1 mt-6 lg:mt-12">
            <div className="bg-background rounded-2xl shadow-sm border border-gray-200 p-6 md:p-8">

              <div className="space-y-6">
                <div>
                  <h2 className="text-2xl font-bold text-secondary">Sign In</h2>
                  <p className="text-sm text-secondary/50 mt-1">Please enter your credentials to access your account</p>
                </div>

                <form onSubmit={handleSubmit} className="space-y-5">
                  <Section title="Authentication" icon={Lock}>
                    <div className="space-y-4">
                      <Field label="Email Address">
                        <div className="relative">
                          <input
                            type="email"
                            name="email"
                            value={formData.email}
                            onChange={handleChange}
                            placeholder="you@example.com"
                            className={inputCls}
                            required
                          />
                          <Mail className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-secondary/30 pointer-events-none" />
                        </div>
                      </Field>
                      <Field label="Password">
                        <div className="relative">
                          <input
                            type={showPassword ? 'text' : 'password'}
                            name="password"
                            value={formData.password}
                            onChange={handleChange}
                            placeholder="••••••••"
                            className={inputCls}
                            required
                          />
                          <button
                            type="button"
                            onClick={togglePasswordVisibility}
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-secondary/40 hover:text-primary transition-colors"
                          >
                            {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                          </button>
                        </div>
                      </Field>
                    </div>
                  </Section>

                  <div className="flex items-center justify-between">
                    <label className="flex items-center gap-2 cursor-pointer group">
                      <input
                        type="checkbox"
                        checked={rememberMe}
                        onChange={() => setRememberMe(!rememberMe)}
                        className="w-4 h-4 rounded border-secondary/30 text-primary focus:ring-primary cursor-pointer transition-all"
                      />
                      <span className="text-xs text-secondary/70 font-medium group-hover:text-primary transition-colors">Remember me</span>
                    </label>
                    <Link to="/forgot-password" title="Recover Password" className="text-xs font-bold text-accent hover:underline">
                      Forgot Password?
                    </Link>
                  </div>

                  <Processing
                    type="submit"
                    loading={isLoading}
                    loadingText="Signing In..."
                    className="w-full flex items-center justify-center gap-2 py-3 rounded-lg bg-primary text-background text-sm font-bold hover:bg-primary/90 active:scale-[0.99] transition-all disabled:opacity-60 disabled:cursor-not-allowed"
                  >
                    Sign In <ArrowRight className="w-4 h-4" />
                  </Processing>

                  {!isAdminTarget && (
                    <>
                      <div className="relative flex items-center justify-center py-2">
                        <div className="absolute border-t border-gray-200 w-full"></div>
                        <span className="bg-background px-3 text-xs text-gray-400 relative font-medium uppercase">Or Continue With</span>
                      </div>

                      <button
                        type="button"
                        onClick={handleGoogleLogin}
                        disabled={isLoading}
                        className="w-full flex items-center justify-center gap-2 py-2.5 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 transition-all text-sm font-bold text-secondary disabled:opacity-50"
                      >
                        <svg viewBox="0 0 24 24" className="w-5 h-5"><path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" /><path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" /><path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" /><path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" /></svg>
                        Continue with Google
                      </button>
                    </>
                  )}
                </form>

                <div className="text-center pt-2 space-y-2">
                  <p className="text-sm text-gray-500">
                    Don't have an account?{' '}
                    <Link
                      to={isProviderTarget ? "/register-provider" : "/register"}
                      className="text-accent font-semibold hover:underline"
                    >
                      {isProviderTarget ? "Register as Provider" : "Create an account"}
                    </Link>
                  </p>
                  {isNativeRoleApp && (
                    <div className="flex items-center justify-center gap-3 text-[11px] text-gray-400 pt-1">
                      <Link to="/privacy-policy" className="hover:text-primary hover:underline">Privacy Policy</Link>
                      <span>•</span>
                      <Link to="/terms-and-conditions" className="hover:text-primary hover:underline">Terms &amp; Conditions</Link>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div >
  );
};

export default React.memo(LoginPage);