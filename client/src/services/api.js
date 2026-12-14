import axios from 'axios';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

export const api = axios.create({
  baseURL: API_URL,
  headers: { 'Content-Type': 'application/json' },
});

// Attach JWT + handle 401 → logout
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      if (window.location.pathname !== '/login') {
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  }
);

export const getErrorMessage = (error) =>
  error?.response?.data?.message || error?.message || 'Something went wrong. Please try again.';

export const authService = {
  login: (email, password) => api.post('/auth/login', { email, password }),
  register: (payload) => api.post('/auth/register', payload),
  logout: () => api.post('/auth/logout'),
  me: () => api.get('/auth/me'),
};

export const userService = {
  list: () => api.get('/users'),
  get: (id) => api.get(`/users/${id}`),
  create: (payload) => api.post('/users', payload),
  update: (id, payload) => api.patch(`/users/${id}`, payload),
  remove: (id) => api.delete(`/users/${id}`),
};

export const monitorService = {
  list: (params) => api.get('/monitors', { params }),
  get: (id, params) => api.get(`/monitors/${id}`, { params }),
  create: (payload) => api.post('/monitors', payload),
  update: (id, payload) => api.patch(`/monitors/${id}`, payload),
  remove: (id) => api.delete(`/monitors/${id}`),
  checkNow: (id) => api.post(`/monitors/${id}/check`),
};

export const incidentService = {
  list: (params) => api.get('/incidents', { params }),
  get: (id) => api.get(`/incidents/${id}`),
  create: (payload) => api.post('/incidents', payload),
  update: (id, payload) => api.patch(`/incidents/${id}`, payload),
  assign: (id, assignedTo) => api.post(`/incidents/${id}/assign`, { assignedTo }),
  addNote: (id, text) => api.post(`/incidents/${id}/notes`, { text }),
};

export const analyticsService = {
  dashboard: () => api.get('/analytics/dashboard'),
  service: (id) => api.get(`/analytics/services/${id}`),
};

export const publicService = {
  status: () => api.get('/public/status'),
  report: (payload) => api.post('/public/report', payload),
};
