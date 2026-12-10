import type { RequestHandler } from "express";
import type { z } from "zod";
import {
  kanjiAdminListQuerySchema,
  kanjiBulkMetadataSchema,
  kanjiIdParamSchema,
  pageQuerySchema,
  kanjiInputSchema,
  kanjiListQuerySchema,
} from "@app/shared";
import { badRequest } from "../../errors.js";
import {
  bulkUpdateKanjiMetadata,
  createKanji,
  listAdminKanji,
  deleteKanji,
  getKanjiById,
  listKanji,
  updateKanji,
} from "./kanji.service.js";

function issuesMessage(error: z.ZodError) {
  return error.issues.map((i) => i.message).join(", ");
}

export const getKanjiList: RequestHandler = async (req, res, next) => {
  try {
    const result = kanjiListQuerySchema.safeParse(req.query);

    if (!result.success) {
      next(badRequest(issuesMessage(result.error)));
      return;
    }

    res.status(200).json(await listKanji(result.data));
  } catch (error) {
    next(error);
  }
};

export const getKanjiByIdHandler: RequestHandler = async (req, res, next) => {
  try {
    const params = kanjiIdParamSchema.safeParse(req.params);

    if (!params.success) {
      next(badRequest(issuesMessage(params.error)));
      return;
    }

    res
      .status(200)
      .json(
        await getKanjiById(
          params.data.id,
          pageQuerySchema.parse(req.query).page,
        ),
      );
  } catch (error) {
    next(error);
  }
};

export const createKanjiHandler: RequestHandler = async (req, res, next) => {
  try {
    const result = kanjiInputSchema.safeParse(req.body);

    if (!result.success) {
      next(badRequest(issuesMessage(result.error)));
      return;
    }

    res
      .status(201)
      .json({ kanji: await createKanji(result.data, req.user!.id) });
  } catch (error) {
    next(error);
  }
};

export const updateKanjiHandler: RequestHandler = async (req, res, next) => {
  try {
    const params = kanjiIdParamSchema.safeParse(req.params);

    if (!params.success) {
      next(badRequest(issuesMessage(params.error)));
      return;
    }

    const body = kanjiInputSchema.safeParse(req.body);

    if (!body.success) {
      next(badRequest(issuesMessage(body.error)));
      return;
    }

    res.status(200).json({
      kanji: await updateKanji(params.data.id, body.data, req.user!.id),
    });
  } catch (error) {
    next(error);
  }
};

export const deleteKanjiHandler: RequestHandler = async (req, res, next) => {
  try {
    const params = kanjiIdParamSchema.safeParse(req.params);

    if (!params.success) {
      next(badRequest(issuesMessage(params.error)));
      return;
    }

    await deleteKanji(params.data.id, req.user!.id);
    res.status(204).end();
  } catch (error) {
    next(error);
  }
};

export const getAdminKanjiList: RequestHandler = async (req, res) => {
  const query = kanjiAdminListQuerySchema.parse(req.query);
  res.json(await listAdminKanji(query));
};

export const bulkUpdateKanjiMetadataHandler: RequestHandler = async (
  req,
  res,
) => {
  const result = kanjiBulkMetadataSchema.safeParse(req.body);
  if (!result.success) {
    throw badRequest(
      "Chọn từ 1 đến 20 chữ Kanji khác nhau và một giá trị phân loại hợp lệ.",
    );
  }
  res.json(await bulkUpdateKanjiMetadata(result.data, req.user!.id));
};
