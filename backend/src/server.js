import accountCleanup from "./jobs/accountCleanup.js";
import cron from "node-cron";

import express from "express";
import dotenv from "dotenv";
dotenv.config();
import { emailoptions } from "../services/emailservices.js";
import cors from "cors";
import taskRoutes from "./routes/routes.js";
import cookieParser from "cookie-parser";
const app = express();
app.use(cookieParser());

app.use(cors({
    origin: [
        "http://localhost:5501",
        "http://localhost:5502",
        "http://127.0.0.1:5501",
        "http://127.0.0.1:5500",
        "http://localhost:5500",
        "https://task-manager-frontend-gmu4m4nma-aliraza-s-project.vercel.app",
        "https://task-manager-frontend-plum-alpha.vercel.app"
    ],
    credentials: true
}));
app.options(/.*/, cors());
app.use(express.json());
app.use(taskRoutes);

// added aa time schedule for cleanup tha expire users basis on contry 
cron.schedule("0 0 * * *", () => {
  accountCleanup();
}, {
  timezone: "Asia/Karachi"
});

app.listen(3000, () => {
    console.log("Server running on port 3000");
});









