import type { Request, Response } from "express";
import { env } from "../../config/env.js";
import { Doctor } from "../doctors/doctor.model.js";

const DEPARTMENTS = [
  "Cardiology",
  "Neurology",
  "Pediatrics",
  "Dermatology",
  "Orthopedics",
  "General Medicine",
] as const;

const KEYWORD_MAP: Record<string, string[]> = {
  Cardiology: ["chest pain", "heart", "palpitation", "blood pressure", "hypertension", "cholesterol"],
  Neurology: ["headache", "migraine", "seizure", "numbness", "memory", "stroke", "dizziness"],
  Pediatrics: ["child", "baby", "infant", "kid", "toddler"],
  Dermatology: ["skin", "rash", "acne", "itch", "eczema", "allergy"],
  Orthopedics: ["bone", "joint", "back pain", "knee", "fracture", "arthritis"],
  "General Medicine": ["fever", "cold", "cough", "flu", "fatigue", "stomach", "nausea"],
};

const SYSTEM_PROMPT = `You are the MediNest AI Health Assistant, a healthcare triage helper.
Analyze the patient's description and respond ONLY with valid JSON (no markdown fences) in this exact shape:
{"department":"<one of: Cardiology, Neurology, Pediatrics, Dermatology, Orthopedics, General Medicine>","guidance":"<2-3 sentences: summarize likely concern, recommend the department, and remind the patient this is not a professional diagnosis>"}`;

interface TriageResult {
  department: (typeof DEPARTMENTS)[number];
  guidance: string;
}

function ruleBasedTriage(prompt: string): TriageResult {
  const lower = prompt.toLowerCase();
  let bestDept: TriageResult["department"] = "General Medicine";
  let bestScore = 0;

  for (const [dept, keywords] of Object.entries(KEYWORD_MAP)) {
    const score = keywords.reduce((acc, kw) => acc + (lower.includes(kw) ? 1 : 0), 0);
    if (score > bestScore) {
      bestScore = score;
      bestDept = dept as TriageResult["department"];
    }
  }

  return {
    department: bestDept,
    guidance: `Based on your symptoms, consulting a ${bestDept} specialist is recommended. Please book a ${bestDept} consultation on MediNest for an in-depth evaluation. This guidance is informational and does not replace a licensed physician's diagnosis.`,
  };
}

async function geminiTriage(prompt: string): Promise<TriageResult | null> {
  if (!env.GEMINI_API_KEY) return null;

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${env.GEMINI_AI_MODEL}:generateContent?key=${env.GEMINI_API_KEY}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.3, maxOutputTokens: 512 },
        }),
        signal: AbortSignal.timeout(20_000), // Never hang the triage endpoint
      }
    );

    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
      console.error(`Gemini API error ${res.status}:`, errBody.error?.message ?? "unknown");
      return null;
    }

    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return null;

    const parsed = JSON.parse(jsonMatch[0]) as { department?: string; guidance?: string };
    const department = DEPARTMENTS.find(
      (d) => d.toLowerCase() === (parsed.department ?? "").toLowerCase()
    );

    if (!department || !parsed.guidance) return null;

    return { department, guidance: parsed.guidance };
  } catch (err) {
    console.error("Gemini triage error:", err);
    return null;
  }
}

// POST /api/v1/ai/triage — LLM-powered symptom triage with specialist matching
export async function triage(req: Request, res: Response): Promise<void> {
  try {
    const { prompt } = req.body as { prompt?: string };
    if (!prompt || !prompt.trim()) {
      res.status(400).json({ success: false, message: "Describe your symptoms or health question first" });
      return;
    }

    const geminiResult = await geminiTriage(prompt.trim());
    const result = geminiResult ?? ruleBasedTriage(prompt);

    const specialists = await Doctor.find({ department: result.department, isVerified: true, isSuspended: false })
      .sort({ rating: -1, reviewCount: -1 })
      .limit(3)
      .select("_id name department specialization city clinicName fee rating reviewCount avatarUrl isVerified")
      .lean();

    res.status(200).json({
      success: true,
      guidance: result.guidance,
      department: result.department,
      source: geminiResult ? "gemini" : "rules",
      specialists,
      disclaimer:
        "AI recommendations are for initial guidance only and do not replace professional medical advice.",
    });
  } catch (err) {
    console.error("AI triage error:", err);
    res.status(500).json({ success: false, message: "AI assistant is temporarily unavailable" });
  }
}
