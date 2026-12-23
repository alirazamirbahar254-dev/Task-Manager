import pool from "../db.js";
// bcrypt passwords ko hash karke securely store karne ke liye use hota hai,
import bcrypt from "bcrypt";

// crypto for generating random password js build in 
import crypto from "crypto";
import jwt from "jsonwebtoken";
import { emailoptions } from "../../services/emailservices.js";

// Controller function to enter tasks in  the database
const createtask = async (req, res) => {

const {title,description,columnid,completed} = req.body;

try{ 
const result = await pool.query(`INSERT INTO tasks (title,description,columnid,completed,user_id)
VALUES ($1,$2,$3,$4,$5) RETURNING*`,
[title, description, columnid, completed,req.loginuser.user_id]);
res.status(201).json(result.rows[0])

}catch (error) {
console.error(error);
res.status(400).json({error:"Failed to create tasks"})
}
}

// Controller function to retrieve alltasks from the database
const getAllTasks = async (req, res) => {

try{
const result = await pool.query("SELECT * FROM  tasks where user_id = $1",[req.loginuser.user_id]);
res.status(200).json(result.rows); 
}catch (error) {
res.status(400).json({ error: "Failed to retrieve tasks" });
}
}

//Controller function to retrieve a task from the database
const getTask = async (req, res) => {

try{
const result = await pool.query("select*from tasks where id = $1 and user_id = $2", [req.params.id, req.loginuser.user_id]);
res.status(200).json(result.rows); 
}catch (error) {
res.status(400).json({ error: "Failed to retrieve tasks" });
}
}

//Controller function to update the tasks 
const updatetask = async (req, res) => {

try{ 

const { title, description, columnid, completed} = req.body;
const { id } = req.params;

const result = await pool.query(`UPDATE tasks 
SET title = $1, description = $2, columnid = $3, completed = $4 WHERE id = $5 AND user_id = $6  RETURNING*`,[title,description,columnid,completed,id, req.loginuser.user_id]); 
res.status(200).json(result.rows);
}catch (error) {
console.error(error);
res.status(400).json({error: "Failed to update task"});
}
}

//Controller function to delete the tasks 

const deletetask = async (req, res) => {
try{

const {id} = req.params;

const result = await pool.query(`DELETE FROM tasks WHERE id = $1 AND user_id = $2 RETURNING *`, [id,req.loginuser.user_id]);
//
if (result.rows.length === 0) {
return res.status(404).json({ error: "Task not found" });
}

res.status(200).json(result.rows);
}catch (error){
res.status(400).json({error: "Failed to delete task"});
}
}

//controller fuction for register to users 
const registerusers = async (req, res) => {
const {name,email,password} = req.body;

//regex validation function for password useing lookahead rull(?=.* )  
const passwordregex =/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,64}$/;
if(!passwordregex.test(password)){
return res.status(400).send("🔐 Password must contain at least 8 characters, one letter, one number, and one special character.")
}

//regex validation function for email  
const emailregex =/^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/;
if(!emailregex.test(email)){
return res.status(400).send("Please enter a valid 📧 Email address")
}

//convert password in the hashing form 
const saltRounds = 10;

const hashedpassword = await bcrypt.hash(password, saltRounds);
try{
const register = await pool.query(`insert into users (name,email,password)
values($1,$2,$3) RETURNING id, name, email`,[name,email,hashedpassword])
res.status(201).send("Registration successful");

}catch(error){

if(error.code === "23505"){
res.status(409).json({message:"Email already exists"});
}
}
}

const loginuser = async (req, res) => {
const {email, password}  = req.body;
const login =  await pool.query(`select * from users where email = $1`, [email])


if(!email){
  res.status(400).json({
    message:"user is undefine"
  })
}

const {id:user_id , password:hashedpassword, name, email: useremail,token_number: token_number, deleted_at:deleted_at, deletion_expires_at:deletion_expires_at} = login.rows[0];

const compare = await bcrypt.compare(password,hashedpassword);

let token;
let refreshtoken;

if(compare){
if(deleted_at){
  if (new Date(deletion_expires_at).getTime() > Date.now()) {
const update = await pool.query(`update users 
set deleted_at = NULL, deletion_expires_at = NULL
 where id = $1`, [user_id])

}else{
 return res.status(410).json({
    message:"Recovery period has expired"
  });
}
}
    
const update = pool.query(`update users SET last_refresh = CURRENT_TIMESTAMP,session_start=CURRENT_TIMESTAMP where id =$1`,[user_id])
const payload = {user_id, token_number}
const secret = process.env.JWT_SECRET;
token = jwt.sign(payload, secret, {expiresIn : '1h'})   


// refresh for user to continue work 
const refresh = process.env.REFRESH_SECRET;
refreshtoken = jwt.sign(payload, refresh, {expiresIn : '10d'})
}else {
    console.log("password incorrect")
    return res.status(401).json({
  message: "Incorrect email or password"
});
}

// Store refresh token securely in an HttpOnly cookie
res.cookie("refreshtoken", refreshtoken, {httpOnly : true, sameSite: "none",
secure: true
})
console.log("Refresh cookie set");
res.status(200).json({token, name, email: useremail})
}

const refresh = async (req, res) => {
const {refreshtoken} = req.cookies;
console.log(req.cookies);
const refreshSecret = process.env.REFRESH_SECRET;
const accessSecret = process.env.JWT_SECRET;

jwt.verify(refreshtoken, refreshSecret, async (error, decode) =>{
if(error){
    return res.status(401).json({error:"invalide token"})
}

//rolling refresh
const payload = { user_id: decode.user_id, token_number: decode.token_number };
const rolling = await pool.query(`select last_refresh,session_start,token_number from users where id = $1`,[decode.user_id])
// DB se user ka last refresh time nikal rahe hain
const lastrefresh = rolling.rows[0].last_refresh
const session_start = rolling.rows[0].session_start
const token_number = rolling.rows[0].token_number

if(token_number !== decode.token_number){
    return res.status(401).json({
        message:"Token has been invalidated, please login again"
    })
}

// Abhi ke time aur last refresh ke time ka difference nikal rahe hain
const difference = Date.now() - new Date(lastrefresh).getTime()

const sessiondifference = Date.now() - new Date(session_start).getTime()

const thirtydays = 30 * 24 * 60 * 60 * 1000
const tendays = 10 * 24 * 60 * 60 * 1000

if(sessiondifference > thirtydays){
    return res.status(401).json({
        message:"Session expired, please login again"
    })
}

if(difference > tendays){
    return res.status(401).json({
        message:"Session expired, please login again"
    })
}

const token = jwt.sign(payload, accessSecret, {expiresIn : '1h'})
const refreshtoken = jwt.sign(payload,refreshSecret, {expiresIn: "10d"} )
console.log("NEW REFRESH TOKEN:", refreshtoken);

res.cookie("refreshtoken", refreshtoken, {httpOnly:true, sameSite: "none",
secure: true })
const succses = await pool.query(`update users SET last_refresh = CURRENT_TIMESTAMP  where id =$1`,[decode.user_id])
console.log("NEW REFRESH COOKIE SET");
res.status(200).json({token})

})

}

//making a user logout api 
const logout = async(req, res) => {
res.clearCookie("refreshtoken")
res.status(200).json({message:"Logout successful"})
}


//making a controller function for forgotpassword 
const forgotpassword = async(req, res)=>{
 const {email} = req.body
 const forgotpassword = await  pool.query(`select * from users where email = $1`,[email])
 const user = forgotpassword.rows[0]
 if(!user){
    return res.status(404).send({
    message:"user is undefined"
    })
 }

const user_id = user.id;
const payload = {user_id}
const secret = process.env.JWT_FORGOT_SECRET;
const forgottoken = jwt.sign(payload, secret,{expiresIn : "25m"})
const updateresettoken = await pool.query(`update users set reset_token = $1 where id = $2`,[forgottoken, user_id])
const twentyminuts = 25 * 60 * 1000 
const expirytime = new Date(Date.now() + twentyminuts)
const expirytimedb = await pool.query(`update users set reset_token_expiry = $1 where id = $2`, [expirytime, user_id])

await emailoptions(
   process.env.GMAIL_USER,
   user.email,
  "Reset Your Password",
  `Reset your password here: ${process.env.FRONTEND_URL}/reset-password/reset-password.html?token=${forgottoken}`
);

return res.status(200).json({
  message: "Reset link sent successfully."
});
 }

 // making a controller function for resetpassword
const resetpassword = async (req, res) => {
const { newpassword, confirmpassword, token } = req.body;
//regex validation function for password useing lookahead rull(?=.* )  

const passwordregex =/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,64}$/;
if(!passwordregex.test(newpassword)){
  return res.status(400).json({
  message: "Use 8–64 characters, including uppercase and lowercase letters, a number, and a special character."
});
}

  const secret = process.env.JWT_FORGOT_SECRET;
  try {
    // checking that required values are provided
    if (!token || !newpassword || !confirmpassword) {
      return res.status(400).json({
        message: "All fields are required"
      });
    }

    // checking that both passwords match
    if (newpassword !== confirmpassword) {
      return res.status(400).json({
        message: "Passwords do not match"
      });
    }

    // verifying the reset token
    const decode = jwt.verify(token, secret);
    const user_id = decode.user_id;

    // getting the saved token and expiry from the database
    const db = await pool.query(
      `SELECT reset_token, reset_token_expiry
       FROM users
       WHERE id = $1`,
      [user_id]
    );

    const dbresult = db.rows[0];

    // checking that the saved token exists and matches
    if (
      !dbresult ||
      !dbresult.reset_token ||
      dbresult.reset_token !== token ||
      !dbresult.reset_token_expiry
    ) {
      return res.status(401).json({
        error: "Invalid or expired reset token"
      });
    }

    // checking whether the reset token has expired
    if (
      Date.now() >= new Date(dbresult.reset_token_expiry).getTime()
    ) {
      return res.status(401).json({
        error: "Invalid or expired reset token"
      });
    }

    // hashing the new password
    const saltRounds = 10;
    const hashedpassword = await bcrypt.hash(newpassword, saltRounds);

    // updating the password and clearing the reset token
    await pool.query(
      `UPDATE users SET password = $1, reset_token = NULL, reset_token_expiry = NULL WHERE id = $2`, [hashedpassword, user_id]);
    // sending the success response
    return res.status(200).json({
      message: "Password reset successful"
    });

  } catch (error) {
    // handling invalid or expired JWT tokens
    if (
      error.name === "JsonWebTokenError" ||
      error.name === "TokenExpiredError" ||
      error.name === "NotBeforeError"
    ) {
      return res.status(401).json({
        error: "Invalid or expired reset token"
      });
    }

    // handling unexpected errors
    console.error("Reset password error:", error);

    return res.status(500).json({
      message: "Internal server error"
    });
  }
};

//rename function
const editname = async(req, res) => {
try{
const {username} = req.body;
if(username === ""){
return res.status(400).json({message:"please enter a name"})
}
const loginuser = req.loginuser.user_id;
const update = await pool.query(`update users set name = $1 where id = $2`, [username,loginuser]);

return res.status(200).json({
  message :"your name updated successfuly"
})

}catch(error){
return res.status(500).json({
   message: "Failed to update username"
})

}
}

// Update the logged-in user's profile picture
const profile_image = async(req, res) => {

  try{ 
// Check if image was uploaded
  if(!req.file){
  return res.status(400).json({message: "Please select an image"})
  }
 const image = req.file.buffer
 const imagetype = req.file.mimetype
 const user = req.loginuser.user_id;

 const update = await pool.query(`update users set profile_image =$1, profile_image_type =$2 where id = $3`,[image,imagetype,user]);

return res.status(200).json({
  message: "your Profile Picture updated successfuly"
})
  
}catch(error){
return res.status(500).json({
 message: "Failed to update your profile picture"

})
}
}

const getprofile_image = async(req, res) => {
const user = req.loginuser.user_id

const get = await pool.query(`select profile_image, profile_image_type from users where id = $1`,[user]);
const dbresult = get.rows[0]

if(!dbresult.profile_image){
return res.status(400).json({
  message :"undefine user picture"
})
}
return res.type(dbresult.profile_image_type).send(dbresult.profile_image)

}

const remove_profile_image = async(req, res) => {
try{
 const user = req.loginuser.user_id;
 await pool.query(`update users set profile_image = null, profile_image_type = null where id = $1`,[user]);

 return res.status(200).json({
  message: "your Profile Picture was removed successfully"
 })

}catch(error){
 return res.status(500).json({
  message: "Failed to remove your profile picture"
 })
}
}

const verifyemail = async(req, res) => {
try{

const user = req.loginuser.user_id;
const get = await pool.query(`select email from users where id = $1`,[user]);

if (get.rows.length === 0) {
  return res.status(404).json({
    message: "User not found"
  });
}

const dbase = get.rows[0].email

// generating rendom code
const otp = crypto.randomInt(100000, 1000000)
const expiry = new Date(Date.now() + 5 * 60 * 1000);

const saveotp =  await pool.query(`update users set email_verification_otp = $1, email_verification_expires = $2
where id = $3`, [otp, expiry, user])

if(!dbase){
  return res.status(500).json({
  message : " Faild to send code"
})
}

await emailoptions(
   process.env.GMAIL_USER,
   dbase,
  "Verify Your Email",
  `Your verification code is: ${otp}`
);

return res.status(200).json({
  message : "code sended on your email "
})

}catch (error){
  return res.status(500).json({
    message : "failed to send code"
  })
}
}

const verifyotp = async(req, res) => {
  
  try{ 
  const otp = req.body.otp
  const user = req.loginuser.user_id
  const dbotp = await pool.query(`select email_verification_otp, email_verification_expires from users  where id =$1`, [user])
  const database = dbotp.rows[0].email_verification_expires
  const databaseotp = dbotp.rows[0].email_verification_otp
  const currenttime = new Date(Date.now())
 
if(String(otp) !== String(databaseotp)){
  return res.status(400).json({
    message : "Invalid OTP"
  })
}

if(currenttime > database ){
return res.status(400).json({
  message : "OTP expired"
})
}

const cleardb = await pool.query(`update users set  email_verification_otp = $1, email_verification_expires = $2 where id =$3`,[null, null, user] )
return res.status(200).json({
  message : "OTP verified successfully"
})

}catch(error){
return res.status(500).json({
  message :"Internal server error"
  })
}

}

const change_email = async(req, res) => {
try{ 
const email = req.body.email;
const id = req.loginuser.user_id 

if(!email){
return res.status(400).json({
  message : "undefined email"
})
}

if(!id){
  return res.status(400).json({
  message : "undefined user_id"
})
}

const db = await pool.query(`select email from users where id = $1`, [id])

if (db.rows.length === 0) {
  return res.status(404).json({
    message: "User not found"
  });
}

const dbemail = db.rows[0].email

if(!dbemail){
  return res.status(500).json({
  message : " Faild to send code"
})
}

const emailregex =/^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/;
if(!emailregex.test(email)){
return res.status(400).json({ 
  message : "Please enter a valid 📧 Email address"})
}

const otp = crypto.randomInt(100000, 1000000)
const expiry = new Date(Date.now() + 5 * 60 * 1000);

const saveotp = await pool.query(`update users set new_email = $1, new_email_otp = $2, new_email_otp_expiry = $3 where id = $4`, 
  [email, otp, expiry, id]
)

await emailoptions(
   process.env.GMAIL_USER,
   email,
  "Verify Your Email",
  `Your verification code is: ${otp}`
);

return res.status(200).json({
  message : "code sended on your email "
})

}catch (error){
  console.error(error);
  return res.status(500).json({
    message: "Internal server error"
  });
}
}

const change_email_otp = async(req, res) => {
try{ 
const id = req.loginuser.user_id
const otp = req.body.otp
const db_data = await pool.query(`select new_email,new_email_otp,new_email_otp_expiry from users where id = $1`, [id])
const new_email = (await db_data).rows[0].new_email;
const new_email_otp =(await db_data).rows[0].new_email_otp;
const otp_expiry = (await db_data).rows[0].new_email_otp_expiry
const time = new Date(Date.now())

if(String(otp) !== String(new_email_otp)){
  return res.status(400).json({
    message : "Invalid OTP"
  })
}

if(time > otp_expiry){
  return res.status(400).json({
    message : "OTP expired"
  })
}

const update_new_email  = await pool.query(`UPDATE users SET email = $1 WHERE id = $2`,
  [new_email, id]
);

const update_users = await pool.query(`update users set new_email = $1,new_email_otp = $2,new_email_otp_expiry = $3 where id = $4`,
   [null,null,null, id])

return res.status(200).json({
  message : "Email Updated successfully"
})

}catch(error){
return res.status(500).json({
  message :"Internal server error"
  })
}
}


const logout_all = async(req, res) => {
  
try{ 
const id = req.loginuser.user_id
const db = await pool.query(`update users set token_number = token_number + 1 where id=$1`,[id])

res.clearCookie("refreshtoken")
res.status(200).json({message:"Logout_all successful"})

}catch (error){
  console.error(error)
  return res.status(500).json({
  message :"Internal server error"
  })

}
}

const delete_account = async(req, res) => {
const id = req.loginuser.user_id
try{ 
const db = await pool.query(`UPDATE users
SET 
    deleted_at = NOW(),
    deletion_expires_at = NOW() + INTERVAL '30 days'
WHERE id = $1
RETURNING id, deleted_at, deletion_expires_at`, [id])


if (db.rowCount === 1){
  res.status(200).json({
    message:"Account scheduled for deletion"
  })
}else{
res.status(404).json({
  message:"User not found"
})
}

}catch (error){
  console.error(error)
  return res.status(500).json({
  message :"Internal server error"
  })
}
}

export { 
    createtask, 
    getAllTasks, 
    getTask, 
    updatetask, 
    deletetask, 
    registerusers,
    loginuser,
    refresh,
    logout,
    forgotpassword,
    resetpassword,
    editname,
    profile_image,
    getprofile_image,
    remove_profile_image,
    verifyemail,
    verifyotp,
    change_email,
    change_email_otp,
    logout_all,
    delete_account,
};


