import { io } from 'socket.io-client';

const isLocalViteDev =
  import.meta.env.DEV &&
  typeof window !== 'undefined' &&
  (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

const SERVER_URL = isLocalViteDev
  ? window.location.origin
  : (import.meta.env.VITE_BACKEND_URL
    ? import.meta.env.VITE_BACKEND_URL.replace('/api', '')
    : window.location.origin);

let socket = null;

/**
 * Get or create the singleton socket instance with persistent reconnection.
 */
const getSocket = () => {
  if (!socket) {
    socket = io(SERVER_URL, {
      auth: {
        token: null,
      },
      transports: ['websocket', 'polling'],
      autoConnect: false,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 15000,
    });
  }
  return socket;
};

/**
 * Connect or refresh socket authentication with a fresh JWT token.
 */
const connectSocket = (token) => {
  const s = getSocket();
  if (!token) return s;

  const prevToken = s.auth?.token;
  s.auth = { token };

  if (s.connected && prevToken && prevToken !== token) {
    s.disconnect();
    s.connect();
  } else if (!s.connected) {
    s.connect();
  }
  return s;
};

/**
 * Disconnect and destroy singleton socket instance.
 */
const disconnectSocket = () => {
  if (socket) {
    if (socket.connected) {
      socket.disconnect();
    }
    socket = null;
  }
};

export { getSocket, connectSocket, disconnectSocket };
