import type { Request, Response } from "express";
import mongoose from "mongoose";
import { Appointment } from "../appointments/appointment.model.js";
import { User } from "../auth/user.model.js";

export async function getOperatorAnalytics(req: Request, res: Response): Promise<void> {
  try {
    const requestedOperatorId =
      req.user?.role === "ADMIN" && typeof req.query.operatorId === "string"
        ? req.query.operatorId
        : req.user?.userId;

    if (!requestedOperatorId || !mongoose.isValidObjectId(requestedOperatorId)) {
      res.status(400).json({ success: false, message: "Valid operatorId is required" });
      return;
    }

    const operatorObjectId = new mongoose.Types.ObjectId(requestedOperatorId);

    const [result] = await Appointment.aggregate([
      {
        $match: {
          operatorId: operatorObjectId,
          paymentStatus: "PAID",
          status: { $in: ["CONFIRMED", "IN_PROGRESS", "COMPLETED"] },
        },
      },
      {
        $facet: {
          summary: [
            {
              $group: {
                _id: "$operatorId",
                totalRevenue: { $sum: "$fee" },
                totalAppointments: { $sum: 1 },
                avgRating: { $avg: "$rating" },
              },
            },
          ],
          monthlyVolume: [
            {
              $group: {
                _id: {
                  $dateToString: {
                    format: "%Y-%m",
                    date: { $ifNull: ["$appointmentDate", "$createdAt"] },
                  },
                },
                appointments: { $sum: 1 },
                revenue: { $sum: "$fee" },
              },
            },
            { $sort: { _id: 1 } },
            {
              $project: {
                _id: 0,
                month: "$_id",
                appointments: 1,
                revenue: 1,
              },
            },
          ],
          // Average patient rating per doctor (only rated visits count)
          doctorRatings: [
            { $match: { rating: { $ne: null } } },
            {
              $group: {
                _id: "$doctorId",
                doctorName: { $first: "$doctorName" },
                department: { $first: "$department" },
                avgRating: { $avg: "$rating" },
                ratings: { $sum: 1 },
              },
            },
            { $sort: { avgRating: -1, ratings: -1 } },
            {
              $project: {
                _id: 0,
                doctorId: "$_id",
                doctorName: 1,
                department: 1,
                avgRating: { $round: ["$avgRating", 1] },
                ratings: 1,
              },
            },
          ],
        },
      },
      {
        $project: {
          totalRevenue: { $ifNull: [{ $first: "$summary.totalRevenue" }, 0] },
          totalAppointments: { $ifNull: [{ $first: "$summary.totalAppointments" }, 0] },
          avgRating: {
            $round: [{ $ifNull: [{ $first: "$summary.avgRating" }, 0] }, 1],
          },
          monthlyVolume: 1,
          doctorRatings: 1,
        },
      },
    ]);

    res.status(200).json({
      success: true,
      operatorId: requestedOperatorId,
      totalRevenue: result?.totalRevenue ?? 0,
      totalAppointments: result?.totalAppointments ?? 0,
      avgRating: result?.avgRating ?? 0,
      monthlyVolume: result?.monthlyVolume ?? [],
      doctorRatings: result?.doctorRatings ?? [],
    });
  } catch (err) {
    console.error("Operator analytics error:", err);
    res.status(500).json({ success: false, message: "Failed to compute operator analytics" });
  }
}

// GET /api/v1/analytics/admin — platform-wide overview for the admin dashboard
export async function getAdminAnalytics(_req: Request, res: Response): Promise<void> {
  try {
    const [revenueResult, totalUsers, activeAppointments, topSpecialties] = await Promise.all([
      Appointment.aggregate([
        { $match: { paymentStatus: "PAID" } },
        { $group: { _id: null, total: { $sum: "$fee" } } },
      ]),
      User.countDocuments(),
      Appointment.countDocuments({ status: { $in: ["CONFIRMED", "IN_PROGRESS"] } }),
      Appointment.aggregate([
        { $match: { status: { $in: ["CONFIRMED", "IN_PROGRESS", "COMPLETED"] } } },
        { $group: { _id: "$department", bookings: { $sum: 1 }, revenue: { $sum: "$fee" } } },
        { $sort: { bookings: -1 } },
        { $limit: 5 },
        { $project: { _id: 0, department: "$_id", bookings: 1, revenue: 1 } },
      ]),
    ]);

    res.status(200).json({
      success: true,
      totalRevenue: revenueResult[0]?.total ?? 0,
      totalUsers,
      activeAppointments,
      topSpecialties,
    });
  } catch (err) {
    console.error("Admin analytics error:", err);
    res.status(500).json({ success: false, message: "Failed to compute admin analytics" });
  }
}