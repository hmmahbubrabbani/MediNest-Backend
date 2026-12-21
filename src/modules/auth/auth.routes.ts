import { Router } from "express";
import { authenticate } from "../../middleware/auth.js";
import { register, login, googleLogin, getMe, logout } from "./auth.controller.js";

const router = Router();

router.post("/register", register);
router.post("/login", login);
router.post("/google", googleLogin);
router.get("/me", authenticate, getMe);
router.post("/logout", logout);

export default router;