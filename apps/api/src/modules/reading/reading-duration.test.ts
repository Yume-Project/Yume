import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { submitQuiz } = vi.hoisted(() => ({ submitQuiz: vi.fn() }));
vi.mock("./reading.service.js", () => ({ submitReadingQuiz: submitQuiz }));
import { submitReading } from "./reading.controller.js";
import { errorHandler } from "../../middleware/error.js";

function app() {
  const instance = express();
  instance.use(express.json());
  instance.use((req, _res, next) => {
    req.user = { id: 1, role: "USER" };
    next();
  });
  instance.post("/submit", submitReading);
  instance.use(errorHandler);
  return instance;
}
const answers = [{ questionId: 2, selectedOption: 0 }];
beforeEach(() => {
  vi.resetAllMocks();
  submitQuiz.mockResolvedValue({ result: { id: 1 }, details: [] });
});

describe("quiz duration at the HTTP boundary", () => {
  it.each([0.5, -1, 2_147_483_648, 1e100, "Infinity", "NaN", "not-a-number"])(
    "rejects unpersistable duration %j before submitting",
    async (timeSpent) => {
      const response = await request(app())
        .post("/submit")
        .send({ passageId: 1, timeSpent, answers });
      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe("BAD_REQUEST");
      expect(submitQuiz).not.toHaveBeenCalled();
    },
  );
  it.each([0, 5, 2_147_483_647, "5", undefined])(
    "preserves supported duration %j and response shape",
    async (timeSpent) => {
      const response = await request(app())
        .post("/submit")
        .send({ passageId: 1, timeSpent, answers });
      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        success: true,
        data: { result: { id: 1 }, details: [] },
      });
      expect(submitQuiz).toHaveBeenCalledWith(
        1,
        1,
        Number(timeSpent ?? 0),
        answers,
      );
    },
  );
});
