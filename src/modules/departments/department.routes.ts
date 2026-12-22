import { Router } from "express";
import { listDepartments } from "./department.controller.js";

const router = Router();

// Public: category names for filters, forms, and homepage cards
router.get("/", listDepartments);

export default router;
