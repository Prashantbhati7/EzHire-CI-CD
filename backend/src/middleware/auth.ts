import { NextFunction, Request, Response } from "express"
import { pool } from "../utils/db.js";
import jwt, { JwtPayload } from 'jsonwebtoken';
import ApiError from "../utils/ApiError.js";
import { redisClient } from "../utils/redis.js";

interface User {
    user_id:number,
    name:string,
    email:string,
    password:string,
    phone_number:string,
    role:'jobseeker'|'recruiter',
    bio?:string,
    resume?:string,
    resume_public_id?:string,
    profile_pic?:string,
    profile_pic_public_id?:string,
    skills?:string[],
    subscription:string|null
}
export interface AuthenticatedRequest extends Request{
    user?:User
}


export const isAuth = async(req:AuthenticatedRequest,res:Response,next:NextFunction) : Promise<void> =>{
    try{
        const token = req.cookies?.token || req.headers.authorization?.split(' ')[1];
        if (!token) {
            throw new Error("token not found");
        }
        const isBlackListed = await redisClient.get(`logout:${token}`);
        if (isBlackListed) throw new ApiError(401,"User is Logged Out");
        const decodedToken = await jwt.verify(token,process.env.JWT_SECRET as string) as JwtPayload;
        
        const result = await pool.query(
            `SELECT u.user_id,u.name,u.email,u.phone_number,u.role,u.bio,u.resume,u.resume_public_id,
                    u.profile_pic,u.profile_pic_public_id,u.subscription,
                    ARRAY_AGG(s.name) FILTER (WHERE s.name IS NOT NULL) AS skills
             FROM users u
             LEFT JOIN user_skills us ON u.user_id = us.user_id
             LEFT JOIN skills s ON us.skill_id = s.skill_id
             WHERE u.email = $1
             GROUP BY u.user_id`,
            [decodedToken.email]
        );
        if (result.rows.length === 0) throw new ApiError(404,"User not Authenticated ")
        req.user = result.rows[0] as User;
        next();
    }catch(error){
        next(error);
    }
}