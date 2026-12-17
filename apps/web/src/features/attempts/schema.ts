import z from "zod";

export const createAttemptSchema = z.object({
    assessmentId: z.string().min(3, ),
    studentName: z.string().min(3, "Please Enter your Full Name"),
    studentId: z.string().min(3, "Please enter you student id or registration"),
    studentEmail: z.email("Please enter a valid email").trim().min(1, "Please Enter your email")
})