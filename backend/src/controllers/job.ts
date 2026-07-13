import axios from "axios";
import { AuthenticatedRequest } from "../middleware/auth.js";
import ApiError from "../utils/ApiError.js";
import AsyncHandler from "../utils/AsyncHandler.js";
import getBuffer from "../utils/buffer.js";
import { pool } from "../utils/db.js";
import { applicationStatusUpdateTemplate } from "../template.js";
import { PublishToTopic } from "../producer.js";

type uploadResponse = {
    url:string,
    public_id:string
}



const createCompany = AsyncHandler(async(req:AuthenticatedRequest,res,next)=>{
    const user = req.user;
    if (!user ) throw new ApiError(401,"Not Authenticated");
    if (user.role==='jobseeker') throw new ApiError(403,"Not Authorized");
    const {name,description,website} = req.body;
    if (!name || name.trim() === '' || !description || description.trim() === '' || !website || website.trim() === '') throw new ApiError(400,"All fields are required");
    const existingCompany = await pool.query('SELECT * FROM companies WHERE name = $1', [name]);
    if (existingCompany.rows.length > 0) throw new ApiError(409,"Company already exists");
    const file = req.file;
    if (!file) throw new ApiError(400,"Logo File is Required");
    const fileBuffer = getBuffer(file);
    if (!fileBuffer || !fileBuffer.content) throw new ApiError(500,"Failed to genreate Buffer");
    const {data:{url,public_id}} = await axios.post<uploadResponse>(`${process.env.UPLOAD_SERVICE}/api/utils/upload`,{buffer:fileBuffer.content,public_id:null},{
        headers:{
            'Content-Type':'application/json'
        }
    })
    const company = await pool.query(
        'INSERT INTO companies(name,description,website,logo,logo_public_id,recruiter_id) VALUES($1,$2,$3,$4,$5,$6) RETURNING *',
        [name,description,website,url,public_id,user.user_id]
    );
    if (company.rows.length === 0) throw new ApiError(500,"Failed to create Company");
    return res.status(200).json({"message":"Company Created Successfully","company":company.rows[0]});
})

const deleteCompany = AsyncHandler(async(req:AuthenticatedRequest,res,next)=>{
    const user = req.user;
    if (!user ) throw new ApiError(401,"Not Authenticated");
    const {company_id} = req.params;
    if (!company_id) throw new ApiError(400,"Company Id is required");
    const company = await pool.query('SELECT * FROM companies WHERE company_id = $1', [company_id]);
    if (company.rows.length === 0) throw new ApiError(404,"Invalid Company Id");
    if (company.rows[0].recruiter_id !== user.user_id) throw new ApiError(403,"Not Authorized to delete this company");
    await pool.query('DELETE FROM companies WHERE company_id = $1', [company_id]);
    return res.status(200).json({"message":"Company Deleted Successfully"});
})

const createJob = AsyncHandler(async(req:AuthenticatedRequest,res,next)=>{
    const user = req.user;
    console.log("job creation request recieved")
    console.log("data recieved ",req.body);
    if (!user ) throw new ApiError(401,"Not Authenticated");
    if (user.role==='jobseeker') throw new ApiError(403,"Not Authorized to create job");
    const {title,description,salary,location,job_type,openings,role,work_location,company_id} = req.body;
    if (!title || !description || !salary || !location || !job_type || !openings || !role || !work_location || !company_id) throw new ApiError(400,"All fields are required");
    const companyResult = await pool.query('SELECT company_id FROM companies WHERE company_id = $1 AND recruiter_id = $2', [company_id, user.user_id]);
    if (companyResult.rows.length === 0) throw new ApiError(404,"Company Not Found");
    const jobResult = await pool.query(
        'INSERT INTO jobs(title,description,salary,location,job_type,openings,role,work_location,company_id,posted_by_recruiter_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *',
        [title,description,salary,location,job_type,openings,role,work_location,company_id,user.user_id]
    );
    const job = jobResult.rows[0];
    return res.status(200).json({"message":"Job Created Successfully","job":job});
})


const updateJob = AsyncHandler(async(req:AuthenticatedRequest,res,next)=>{
    const user = req.user;
    if (!user ) throw new ApiError(401,"Not Authenticated");
    const {job_id} = req.params;
    const {title,description,salary,location,role,job_type,openings,work_location,company_id,is_active} = req.body;
    const existingResult = await pool.query('SELECT posted_by_recruiter_id FROM jobs WHERE job_id = $1', [job_id]);
    if (existingResult.rows.length === 0) throw new ApiError(404,"Job Not Found");
    const existingjob = existingResult.rows[0];
    if (existingjob.posted_by_recruiter_id !== user.user_id) throw new ApiError(403,"Not Authorized to update this job");
    const updatedResult = await pool.query(
        `UPDATE jobs SET title=$1,description=$2,salary=$3,location=$4,role=$5,job_type=$6,
         openings=$7,work_location=$8,company_id=$9,is_active=$10 WHERE job_id=$11 RETURNING *`,
        [title,description,salary,location,role,job_type,openings,work_location,company_id,is_active,job_id]
    );
    const updatedJob = updatedResult.rows[0];
    return res.status(200).json({"message":"Job Updated Successfully","job":updatedJob});
})

const getAllComapny = AsyncHandler(async(req:AuthenticatedRequest,res,next)=>{
    console.log("got req to jobs")
    const user = req.user;
    if (!user) throw new ApiError(401,"Not Authenticated");
    const companies = await pool.query('SELECT * FROM companies WHERE recruiter_id = $1', [user.user_id]);
    return res.status(200).json({"message":"Companies Fetched Successfully","companies":companies.rows});
})


const getCompanyDetails = AsyncHandler(async(req:AuthenticatedRequest,res,next)=>{
    console.log("req recieved for company details")
    const {id} = req.params;
    if (!id) throw new ApiError(400,"Company Id is required");
    const result = await pool.query(
        `SELECT c.*,COALESCE(
            (SELECT json_agg(j.*) FROM jobs j WHERE j.company_id = c.company_id),
            '[]'::json
        ) AS jobs
        FROM companies c
        WHERE c.company_id = $1
        GROUP BY c.company_id`,
        [id]
    );
    if (result.rows.length === 0) throw new ApiError(404,"Company Not Found");
    const comapnay = result.rows[0];
    console.log("company is ",comapnay);
    return res.status(200).json({"message":"Company Fetched Successfully","company":comapnay});
})

const getAllActiveJobs = AsyncHandler(async(req,res,next)=>{
    const {title,location} = req.query as {title?:string,location?:string};
    let query = `SELECT j.job_id,j.title,j.description,j.salary,j.location,j.job_type,j.role,j.work_location,c.name AS company_name,c.logo AS company_logo,c.company_id AS company_id,j.created_at FROM jobs j JOIN companies c ON j.company_id = c.company_id WHERE j.is_active = true`;
    const values: any[] = [];
    let paramIndex = 1;
    if (title) {
        values.push(`%${title}%`);
        query += ` AND j.title ILIKE $${paramIndex++}`;
    }
    if (location) {
        values.push(`%${location}%`);
        query += ` AND j.location ILIKE $${paramIndex++}`;
    }
    query += ` ORDER BY j.created_at DESC`;
    const jobs = await pool.query(query, values);
    return res.status(200).json({"message":"Jobs Fetched Successfully","jobs":jobs.rows});
})

const getSingleJob = AsyncHandler(async(req,res,next)=>{
    const {job_id} = req.params;
    if (!job_id) throw new ApiError(400,"Job Id is required");
    const result = await pool.query('SELECT * FROM jobs WHERE job_id = $1', [job_id]);
    if (result.rows.length === 0) throw new ApiError(404,"Job Not Found");
    return res.status(200).json({"message":"Job Fetched Successfully","job":result.rows[0]});
})

const getAllApplicationsForJob = AsyncHandler(async(req:AuthenticatedRequest,res,next)=>{
    const user = req.user;
    if(!user) throw new ApiError(401,"Not Authenticated");
    if (user.role === 'jobseeker') throw new ApiError(403,"Not Authorized to view applications");
    const {job_id} = req.params;
    if (!job_id) throw new ApiError(400,"Job Id is required");
    const jobResult = await pool.query('SELECT posted_by_recruiter_id FROM jobs WHERE job_id = $1', [job_id]);
    if (jobResult.rows.length === 0) throw new ApiError(404,"Job Not Found");
    const job = jobResult.rows[0];
    if (job.posted_by_recruiter_id != user.user_id) throw new ApiError(403,"Not Authorized to view applications");
    const applications = await pool.query(
        `SELECT a.*,j.title AS job_title,j.salary AS job_salary,j.location AS job_location
         FROM applications a
         JOIN jobs j ON a.job_id = j.job_id
         WHERE a.job_id = $1
         ORDER BY a.subscribed DESC, a.applied_at ASC`,
        [job_id]
    );
    return res.status(200).json({"message":"Applications Fetched Successfully","applications":applications.rows});
})


const updateApplication = AsyncHandler(async(req:AuthenticatedRequest,res,next)=>{
    const user = req.user;
    if (!user) throw new ApiError(401,"Not Authenticated");
    if (user.role!='recruiter') throw new ApiError(403,"Not Authorized to update application");
    const {id} = req.params;
    if (!id) throw new ApiError(400,"Application Id is required");
    const appResult = await pool.query('SELECT * FROM applications WHERE application_id = $1', [id]);
    if (appResult.rows.length === 0) throw new ApiError(404,"No Application Found");
    const application = appResult.rows[0];
    const jobResult = await pool.query('SELECT posted_by_recruiter_id,title FROM jobs WHERE job_id = $1', [application.job_id]);
    if (jobResult.rows.length === 0) throw new ApiError(404,"Job Not Found");
    const job = jobResult.rows[0];
    if (job.posted_by_recruiter_id != user.user_id) throw new ApiError(403,"Not Authorized to update application");
    const {status} = req.body;
    if (!status) throw new ApiError(400,"Status is required");
    const updatedResult = await pool.query('UPDATE applications SET status = $1 WHERE application_id = $2 RETURNING *', [status, id]);
    const updatedApplication = updatedResult.rows[0];
    const message = {
        to:application.applicant_email,
        subject:"Application Update - EzHire",
        html:applicationStatusUpdateTemplate(job.title)
    }
    PublishToTopic("send-mail",message).catch((error)=>console.error("Failed to publish message to Kafka : ",error));
    return res.status(200).json({"message":"Application Updated Successfully","job":job,"application":updatedApplication});
})

const deleteJob = AsyncHandler(async(req:AuthenticatedRequest,res,next)=>{
    const user = req.user;
    if (!user) throw new ApiError(401,"Not Authenticated");
    const {id} = req.params;
    const jobResult = await pool.query('SELECT * FROM jobs WHERE job_id = $1', [id]);
    if (jobResult.rows.length === 0) throw new ApiError(404,"Job Doesn't Exists");
    const job = jobResult.rows[0];
    const isOwner = user.user_id === job.recruiter_id;
    if (!isOwner) throw new ApiError(403,"Not Authorized ");
    await pool.query('DELETE FROM jobs WHERE job_id = $1', [id]);
    return res.status(204).json({'message':'Job deleted successfully'});
})

export {createCompany,deleteCompany,createJob,updateJob,getAllComapny,getCompanyDetails,getAllActiveJobs,getSingleJob,getAllApplicationsForJob,updateApplication,deleteJob};