import express from 'express';
import authRoutes from './routes/auth.js';
import jobRoutes from './routes/job.js';
import userRoutes from './routes/user.js';
import paymentRoutes from './routes/payment.js';
import utilsRoutes from './routes/utilsRoute.js';
import ApiError from './utils/ApiError.js';
import cookieParser from 'cookie-parser';
import cors from 'cors';

const app = express();
app.use(express.json({ limit: '50mb' }));
app.use(cookieParser());
app.use(cors({
    origin: process.env.FRONTEND_URL,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Cookie'],
}));
app.use(express.urlencoded({ limit: '50mb', extended: true }));

app.use('/api/auth', authRoutes);
app.use('/api/user', userRoutes);
app.use('/api/payment', paymentRoutes);
app.use('/api/utils', utilsRoutes);
app.use('/api', jobRoutes);


app.use((err:any, req:express.Request, res:express.Response, next:express.NextFunction) => {
    // Explicit ApiError — use its status code
    if (err.statusCode) {
        return res.status(err.statusCode).json({ message: err.message });
    }
    // JWT errors
    if (err.name === 'JsonWebTokenError' || err.name === 'NotBeforeError') {
        return res.status(401).json({ message: 'Invalid token' });
    }
    if (err.name === 'TokenExpiredError') {
        return res.status(401).json({ message: 'Token expired, please login again' });
    }
    // Generic "token not found" thrown as plain Error
    if (err.message === 'token not found') {
        return res.status(401).json({ message: 'Authentication required' });
    }
    // Fallback
    console.error('Unhandled error:', err);
    return res.status(500).json({ message: err.message || 'Internal Server Error' });
})
export default app;