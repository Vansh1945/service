/**
 * Multi-tab safe in-memory store for tracking connected user sockets.
 * Maps userId (string) -> Set<socketId>
 */
const userSocketsMap = new Map();

/**
 * Add a socket connection for a user.
 */
const addUser = (userId, socketId) => {
  if (!userId || !socketId) return;
  const key = userId.toString();
  if (!userSocketsMap.has(key)) {
    userSocketsMap.set(key, new Set());
  }
  userSocketsMap.get(key).add(socketId);
};

/**
 * Remove a specific socketId on disconnect.
 * Only removes the user entry when their last tab/socket disconnects.
 */
const removeUser = (socketId) => {
  if (!socketId) return null;
  for (const [userId, sockets] of userSocketsMap.entries()) {
    if (sockets.has(socketId)) {
      sockets.delete(socketId);
      if (sockets.size === 0) {
        userSocketsMap.delete(userId);
      }
      return userId;
    }
  }
  return null;
};

/**
 * Get the most recent socketId for a given userId (backward-compatible).
 */
const getSocketId = (userId) => {
  if (!userId) return null;
  const sockets = userSocketsMap.get(userId.toString());
  if (!sockets || sockets.size === 0) return null;
  let last = null;
  for (const id of sockets) last = id;
  return last;
};

/**
 * Get all active socketIds for a given userId.
 */
const getSocketIds = (userId) => {
  if (!userId) return [];
  const sockets = userSocketsMap.get(userId.toString());
  return sockets ? Array.from(sockets) : [];
};

/**
 * Check if a user has at least one active socket connection.
 */
const isUserOnline = (userId) => {
  if (!userId) return false;
  const sockets = userSocketsMap.get(userId.toString());
  return Boolean(sockets && sockets.size > 0);
};

/**
 * Get all connected user IDs.
 */
const getConnectedUsers = () => {
  return Array.from(userSocketsMap.keys());
};

module.exports = {
  addUser,
  removeUser,
  getSocketId,
  getSocketIds,
  isUserOnline,
  getConnectedUsers,
  userSocketMap: userSocketsMap,
};
