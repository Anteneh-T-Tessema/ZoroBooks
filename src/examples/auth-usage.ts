import express from 'express';
import { AuthMiddleware } from '../middleware/auth';
import { AuthService } from '../services/AuthService';

// Example usage of authentication middleware in Express routes
const app = express();

// Middleware to parse JSON
app.use(express.json());

// Public routes (no authentication required)
app.post('/auth/login', async (req, res) => {
  try {
    // In a real app, you would inject the EntityManager
    // const authService = new AuthService(entityManager);
    // const result = await authService.login(req.body);
    // res.json(result);
    
    res.json({ message: 'Login endpoint - implement with AuthService' });
  } catch (error) {
    res.status(401).json({ error: error instanceof Error ? error.message : 'Login failed' });
  }
});

app.post('/auth/register', async (req, res) => {
  try {
    // In a real app, you would inject the EntityManager
    // const authService = new AuthService(entityManager);
    // const result = await authService.register(req.body);
    // res.json(result);
    
    res.json({ message: 'Register endpoint - implement with AuthService' });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'Registration failed' });
  }
});

// Protected routes (authentication required)
app.use('/api', AuthMiddleware.authenticate);
app.use('/api', AuthMiddleware.enforceOrganizationIsolation);

// Admin-only routes
app.get('/api/admin/users', 
  AuthMiddleware.authorize(['admin']),
  (req, res) => {
    res.json({ 
      message: 'Admin users endpoint',
      user: req.user,
      organization: req.organization
    });
  }
);

// Accountant and admin routes
app.get('/api/reports/financial', 
  AuthMiddleware.authorize(['admin', 'accountant']),
  (req, res) => {
    res.json({ 
      message: 'Financial reports endpoint',
      user: req.user,
      organization: req.organization
    });
  }
);

// All authenticated users
app.get('/api/profile', (req, res) => {
  res.json({ 
    message: 'User profile endpoint',
    user: req.user,
    organization: req.organization
  });
});

// Token refresh endpoint
app.post('/auth/refresh', async (req, res) => {
  try {
    const { token } = req.body;
    // In a real app, you would inject the EntityManager
    // const authService = new AuthService(entityManager);
    // const result = await authService.refreshToken(token);
    // res.json(result);
    
    res.json({ message: 'Token refresh endpoint - implement with AuthService' });
  } catch (error) {
    res.status(401).json({ error: error instanceof Error ? error.message : 'Token refresh failed' });
  }
});

export default app;