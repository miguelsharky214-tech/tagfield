// Address of the live room server (see server/).
const LIVE = 'https://tagfield.miguelsharky214.workers.dev';
export const SERVER = ['localhost', '127.0.0.1'].includes(location.hostname) ? 'http://127.0.0.1:8787' : LIVE;
