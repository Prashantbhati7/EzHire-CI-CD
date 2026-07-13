import app from './app.js'

import { redisClient } from './utils/redis.js';
import dotenv from 'dotenv';
import { pool } from './utils/db.js';
import { v2 as cloudinary } from 'cloudinary';
import startSendMailConsumer from './consumer.js';
import Razorpay from 'razorpay';
dotenv.config();

export const instance = new Razorpay({
    key_id: process.env.Razorpay_key,
    key_secret: process.env.Razorpay_Secret,
});

cloudinary.config({
    cloud_name: process.env.CLOUD_NAME,
    api_key: process.env.CLOUD_API_KEY,
    api_secret: process.env.CLOUD_API_SECRET
});

startSendMailConsumer();


async function initDb(){
    try{
        await pool.query(`
            DO $$
            BEGIN
            IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'user_role') THEN
                CREATE TYPE user_role AS ENUM ('jobseeker', 'recruiter');
            END IF;
            END $$;
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS users (
                user_id SERIAL PRIMARY KEY,
                name VARCHAR(255) NOT NULL,
                email VARCHAR(255) NOT NULL UNIQUE,
                password VARCHAR(255) NOT NULL,
                phone_number VARCHAR(20) NOT NULL,
                role user_role NOT NULL,
                bio TEXT,
                resume VARCHAR(255),
                resume_public_id VARCHAR(255),
                profile_pic VARCHAR(255),
                profile_pic_public_id VARCHAR(255),
                created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
                subscription TIMESTAMPTZ
            )
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS skills(
                skill_id SERIAL PRIMARY KEY,
                name VARCHAR(255) NOT NULL UNIQUE
            )
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS user_skills(
                user_id INTEGER NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
                skill_id INTEGER NOT NULL REFERENCES skills(skill_id) ON DELETE CASCADE,
                PRIMARY KEY (user_id, skill_id)
            )
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS companies (
                company_id SERIAL PRIMARY KEY,
                name VARCHAR(255) NOT NULL UNIQUE,
                description TEXT,
                website VARCHAR(255),
                logo VARCHAR(255),
                logo_public_id VARCHAR(255),
                recruiter_id INTEGER NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
                created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
            )
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS jobs (
                job_id SERIAL PRIMARY KEY,
                title VARCHAR(255) NOT NULL,
                description TEXT NOT NULL,
                salary VARCHAR(100),
                location VARCHAR(255),
                job_type VARCHAR(100),
                openings INTEGER,
                role VARCHAR(255),
                work_location VARCHAR(100),
                is_active BOOLEAN NOT NULL DEFAULT true,
                company_id INTEGER NOT NULL REFERENCES companies(company_id) ON DELETE CASCADE,
                posted_by_recruiter_id INTEGER NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
                created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
            )
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS applications (
                application_id SERIAL PRIMARY KEY,
                job_id INTEGER NOT NULL REFERENCES jobs(job_id) ON DELETE CASCADE,
                applicant_id INTEGER NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
                applicant_email VARCHAR(255) NOT NULL,
                resume VARCHAR(255),
                resume_public_id VARCHAR(255),
                status VARCHAR(100) NOT NULL DEFAULT 'pending',
                subscribed BOOLEAN NOT NULL DEFAULT false,
                applied_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
                UNIQUE(job_id, applicant_id)
            )
        `);

        console.log("Database initialized successfully");
    }
    catch(err){
        console.log("Error in initializing database ",err);
        throw err;
    } 
}

(async () => {
    try {
        await initDb();
        const PORT = process.env.PORT || 5002;
        app.listen(PORT, () => console.log(`Backend monolith is running on PORT ${PORT}`));
    } catch (err) {
        console.error("Failed to initialize database or start server:", err);
        process.exit(1);
    }
})();