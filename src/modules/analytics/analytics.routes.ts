import { Router } from "express";
import { authenticate, authorize } from "../../middleware/auth.js";
import { getOperatorAnalytics, getAdminAnalytics } from "./analytics.controller.js";

const router = Router();

router.get("/operator", authenticate, authorize("OPERATOR", "ADMIN"), getOperatorAnalytics);
router.get("/admin", authenticate, authorize("ADMIN"), getAdminAnalytics);

export default router;