import { Router } from "express";
import { authenticate, authorize } from "../../middleware/auth.js";
import {
  createSlot,
  updateSlot,
  deleteSlot,
  listSlots,
  listMySlots,
} from "./slot.service.js";

const router = Router();

// Public: browse slots for a doctor (used on the booking page).
// Unscoped listings would expose every operator's schedule, so they require a session.
router.get("/", async (req, res, next) => {
  try {
    const { doctorId, operatorId, date, status } = req.query as Record<string, string | undefined>;

    if (!doctorId && !operatorId) {
      res.status(401).json({
        success: false,
        message: "Authentication required: provide doctorId or operatorId to list slots",
      });
      return;
    }

    const slots = await listSlots({ doctorId, operatorId, date, status });
    res.status(200).json({ success: true, slots });
  } catch (err) {
    next(err);
  }
});

// Authenticated operator: own schedule
router.get("/mine", authenticate, authorize("OPERATOR", "ADMIN"), async (req, res, next) => {
  try {
    const slots = await listMySlots(req.user!.userId);
    res.status(200).json({ success: true, slots });
  } catch (err) {
    next(err);
  }
});

router.post("/", authenticate, authorize("OPERATOR", "ADMIN"), createSlot);
router.patch("/:id", authenticate, authorize("OPERATOR", "ADMIN"), updateSlot);
router.delete("/:id", authenticate, authorize("OPERATOR", "ADMIN"), deleteSlot);

export default router;
