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

const googleLoginSchema = z.object({
  credential: z.string(),
  // Optional role for NEW Google sign-ups (registration flow). Never applies to existing
  // accounts, and ADMIN can never be self-assigned.
  role: z.enum(["USER", "OPERATOR"]).optional(),
});

// Self-service profile update (My Profile page). Only these fields — never role/email.
const updateMeSchema = z.object({
  name: z.string().min(2).max(80).optional(),
  phone: z.string().max(30).optional(),
  bio: z.string().max(500).optional(),
  avatarUrl: z.string().url().optional().or(z.literal("")),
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
  const user = await User.create({
    name,
    email,
    password: hashedPassword,
    role,
    ...(avatarUrl ? { avatarUrl } : {}),
  });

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

// Google OAuth login - verify the Google credential and create/login user
export async function googleLogin(req: Request, res: Response): Promise<void> {
  try {
    const parsed = googleLoginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, message: "Invalid Google credential" });
      return;
    }

    const { credential, role } = parsed.data;

    // Verify the Google ID token against Google's tokeninfo endpoint
    const googleResponse = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`
    );
    const googleData = await googleResponse.json();

    if (!googleResponse.ok || !googleData.sub) {
      console.error("Google token verification failed:", googleData);
      res.status(400).json({ success: false, message: "Failed to verify Google token" });
      return;
    }

    // The token must have been issued for OUR client ID (rejects tokens minted for other apps)
    if (env.GOOGLE_CLIENT_ID && googleData.aud !== env.GOOGLE_CLIENT_ID) {
      res.status(401).json({ success: false, message: "Google token was issued for a different application" });
      return;
    }

    // Only accept tokens from Google's own issuers
    if (googleData.iss !== "https://accounts.google.com" && googleData.iss !== "accounts.google.com") {
      res.status(401).json({ success: false, message: "Invalid Google token issuer" });
      return;
    }

    const { sub: googleId, email, name, picture } = googleData;

    if (!email) {
      res.status(400).json({ success: false, message: "Your Google account has no email address" });
      return;
    }

    // Reject unverified emails (prevents account takeover via unverified addresses)
    if (googleData.email_verified === false || googleData.email_verified === "false") {
      res.status(400).json({ success: false, message: "Google account email is not verified" });
      return;
    }

    // Find existing user by Google ID or email
    let user = await User.findOne({ googleId });

    if (!user) {
      user = await User.findOne({ email });
    }

    if (!user) {
      // Create new user with Google profile
      const defaultPassword = Math.random().toString(36).slice(-8); // Temporary password
      const hashedPassword = await bcrypt.hash(defaultPassword, 10);
      user = await User.create({
        name,
        email,
        password: hashedPassword,
        role: role ?? "USER", // Default role for Google sign-up
        avatarUrl: picture,
        googleId,
      });
    } else {
      // Update existing user's Google profile
      if (picture) {
        user.avatarUrl = picture;
      }
      if (!user.googleId) {
        user.googleId = googleId;
      }
      await user.save();
    }

    // Generate JWT token
    const token = jwt.sign({ userId: String(user._id), role: user.role }, env.JWT_SECRET, { expiresIn: "7d" });
    res.cookie("token", token, cookieOptions);

    res.status(200).json({
      success: true,
      user: { id: user._id, name: user.name, email: user.email, role: user.role, avatarUrl: user.avatarUrl },
    });
  } catch (err) {
    console.error("Google login error:", err);
    res.status(500).json({ success: false, message: "Google login failed" });
  }
}

// Get current user info
export async function getMe(req: Request, res: Response): Promise<void> {
  try {
    const user = await User.findById((req as any).user?.userId).select("-password");
    if (!user) {
      res.status(404).json({ success: false, message: "User not found" });
      return;
    }
    res.status(200).json({
      success: true,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        avatarUrl: user.avatarUrl,
        phone: user.phone,
        bio: user.bio,
      },
    });
  } catch (err) {
    res.status(500).json({ success: false, message: "Failed to get user info" });
  }
}

// Update current user's profile (name, phone, bio, avatar) — used by the My Profile page
export async function updateMe(req: Request, res: Response): Promise<void> {
  try {
    const parsed = updateMeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, message: parsed.error.issues[0]?.message ?? "Invalid profile data" });
      return;
    }
    const updates = parsed.data;
    if (Object.keys(updates).length === 0) {
      res.status(400).json({ success: false, message: "No valid fields provided" });
      return;
    }
    const user = await User.findByIdAndUpdate(req.user?.userId, { $set: updates }, { new: true }).select("-password");
    if (!user) {
      res.status(404).json({ success: false, message: "User not found" });
      return;
    }
    res.status(200).json({
      success: true,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        avatarUrl: user.avatarUrl,
        phone: user.phone,
        bio: user.bio,
      },
    });
  } catch (err) {
    res.status(500).json({ success: false, message: "Failed to update profile" });
  }
}

// Logout - clear the token cookie
export async function logout(req: Request, res: Response): Promise<void> {
  res.clearCookie("token", {
    httpOnly: true,
    secure: env.NODE_ENV === "production",
    sameSite: env.NODE_ENV === "production" ? "none" : "lax",
  });
  res.status(200).json({ success: true, message: "Logged out" });
}