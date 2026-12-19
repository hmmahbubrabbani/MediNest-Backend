import type { Request, Response } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { env } from "../../config/env.js";
import { User } from "./user.model.js";

const registerSchema = z.object({
  name: z.string().min(2).max(80),
  email: z.string().email(),
  password: z
    .string()
    .min(6, "Password must be at least 6 characters")
    .regex(/[A-Z]/, "Must include at least one uppercase letter")
    .regex(/[a-z]/, "Must include at least one lowercase letter"),
  role: z.enum(["USER", "OPERATOR"]).default("USER"), // Never allow self-assigning ADMIN
  avatarUrl: z.string().url().optional().or(z.literal("")),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const cookieOptions = {
  httpOnly: true,
  secure: env.NODE_ENV === "production",
  sameSite: (env.NODE_ENV === "production" ? "none" : "lax") as "none" | "lax",
  maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
};

export async function register(req: Request, res: Response): Promise<void> {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ success: false, message: parsed.error.issues[0]?.message ?? "Invalid input" });
    return;
  }

  const { name, email, password, role, avatarUrl } = parsed.data;
  const existing = await User.findOne({ email });
  if (existing) {
    res.status(409).json({ success: false, message: "Email is already registered" });
    return;
  }

  const hashedPassword = await bcrypt.hash(password, 10);
  const user = await User.create({ name, email, password: hashedPassword, role, avatarUrl });

  const token = jwt.sign({ userId: String(user._id), role: user.role }, env.JWT_SECRET, { expiresIn: "7d" });
  res.cookie("token", token, cookieOptions);

  res.status(201).json({
    success: true,
    user: { id: user._id, name: user.name, email: user.email, role: user.role, avatarUrl: user.avatarUrl },
  });
}

export async function login(req: Request, res: Response): Promise<void> {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ success: false, message: "Invalid email or password format" });
    return;
  }

  const { email, password } = parsed.data;
  const user = await User.findOne({ email }).select("+password");
  if (!user || !(await bcrypt.compare(password, user.password))) {
    res.status(401).json({ success: false, message: "Invalid credentials" });
    return;
  }

  if (user.isSuspended) {
    res.status(403).json({ success: false, message: "Account is suspended" });
    return;
  }

  const token = jwt.sign({ userId: String(user._id), role: user.role }, env.JWT_SECRET, { expiresIn: "7d" });
  res.cookie("token", token, cookieOptions);

  res.status(200).json({
    success: true,
    user: { id: user._id, name: user.name, email: user.email, role: user.role, avatarUrl: user.avatarUrl },
  });
}

export async function getMe(req: Request, res: Response): Promise<void> {
  const user = await User.findById(req.user?.userId).select("-password");
  if (!user) {
    res.status(404).json({ success: false, message: "User not found" });
    return;
  }
  res.status(200).json({ success: true, user });
}

export async function logout(_req: Request, res: Response): Promise<void> {
  res.clearCookie("token", {
    httpOnly: true,
    secure: env.NODE_ENV === "production",
    sameSite: env.NODE_ENV === "production" ? "none" : "lax",
  });
  res.status(200).json({ success: true, message: "Logged out" });
}