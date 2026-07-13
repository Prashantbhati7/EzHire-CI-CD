import axios from 'axios';

const TOKEN_KEY = 'ezhire_token';

export const saveToken = (token: string) => {
    try { localStorage.setItem(TOKEN_KEY, token); } catch {}
};

export const getToken = (): string | null => {
    try { return localStorage.getItem(TOKEN_KEY); } catch { return null; }
};

export const clearToken = () => {
    try { localStorage.removeItem(TOKEN_KEY); } catch {}
};

// Shared axios instance — attaches Authorization header automatically
const api = axios.create({
    withCredentials: true, // still send cookies when same-origin
});

api.interceptors.request.use((config) => {
    const token = getToken();
    if (token) {
        config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
});

export default api;
