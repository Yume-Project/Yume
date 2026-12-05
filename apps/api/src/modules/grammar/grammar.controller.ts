import type { RequestHandler } from "express";
import {
  grammarAdminListQuerySchema,
  grammarBulkJlptInputSchema,
  grammarCreateInputSchema,
  grammarIdParamSchema,
  grammarListQuerySchema,
  grammarUpdateInputSchema,
} from "@app/shared";
import { badRequest } from "../../errors.js";
import {
  bulkUpdateGrammarJlpt,
  createGrammar,
  deleteGrammar,
  getAdminGrammarById,
  getGrammarById,
  getGrammarExamples,
  listAdminGrammars,
  listGrammars,
  updateGrammar,
} from "./grammar.service.js";

export const createGrammarHandler: RequestHandler = async (req, res, next) => {
  try {
    const result = grammarCreateInputSchema.safeParse(req.body);

    if (!result.success) {
      const message = result.error.issues.map((i) => i.message).join(", ");
      next(badRequest(message));
      return;
    }

    res
      .status(201)
      .json({ grammar: await createGrammar(result.data, req.user!.id) });
  } catch (error) {
    next(error);
  }
};

export const getGrammarList: RequestHandler = async (req, res, next) => {
  try {
    const result = grammarListQuerySchema.safeParse(req.query);

    if (!result.success) {
      const message = result.error.issues.map((i) => i.message).join(", ");
      next(badRequest(message));
      return;
    }

    res.status(200).json(await listGrammars(result.data));
  } catch (error) {
    next(error);
  }
};

export const getAdminGrammarList: RequestHandler = async (req, res) => {
  const result = grammarAdminListQuerySchema.safeParse(req.query);
  if (!result.success) {
    throw badRequest(
      result.error.issues.map(({ message }) => message).join(", "),
    );
  }
  res.json(await listAdminGrammars(result.data));
};

export const getGrammarByIdHandler: RequestHandler = async (req, res, next) => {
  try {
    const params = grammarIdParamSchema.safeParse(req.params);

    if (!params.success) {
      const message = params.error.issues.map((i) => i.message).join(", ");
      next(badRequest(message));
      return;
    }

    res.status(200).json({ grammar: await getGrammarById(params.data.id) });
  } catch (error) {
    next(error);
  }
};

export const getAdminGrammarByIdHandler: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const params = grammarIdParamSchema.safeParse(req.params);
    if (!params.success) {
      const message = params.error.issues
        .map((issue) => issue.message)
        .join(", ");
      next(badRequest(message));
      return;
    }

    res
      .status(200)
      .json({ grammar: await getAdminGrammarById(params.data.id) });
  } catch (error) {
    next(error);
  }
};

export const getGrammarExamplesHandler: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const params = grammarIdParamSchema.safeParse(req.params);

    if (!params.success) {
      const message = params.error.issues.map((i) => i.message).join(", ");
      next(badRequest(message));
      return;
    }

    res
      .status(200)
      .json({ examples: await getGrammarExamples(params.data.id) });
  } catch (error) {
    next(error);
  }
};

export const updateGrammarHandler: RequestHandler = async (req, res, next) => {
  try {
    const params = grammarIdParamSchema.safeParse(req.params);
    if (!params.success) {
      const message = params.error.issues
        .map((issue) => issue.message)
        .join(", ");
      next(badRequest(message));
      return;
    }

    const input = grammarUpdateInputSchema.safeParse(req.body);
    if (!input.success) {
      const message = input.error.issues
        .map((issue) => issue.message)
        .join(", ");
      next(badRequest(message));
      return;
    }

    res.status(200).json({
      grammar: await updateGrammar(params.data.id, input.data, req.user!.id),
    });
  } catch (error) {
    next(error);
  }
};

export const deleteGrammarHandler: RequestHandler = async (req, res, next) => {
  try {
    const params = grammarIdParamSchema.safeParse(req.params);
    if (!params.success) {
      const message = params.error.issues
        .map((issue) => issue.message)
        .join(", ");
      next(badRequest(message));
      return;
    }

    await deleteGrammar(params.data.id, req.user!.id);
    res.status(204).send();
  } catch (error) {
    next(error);
  }
};

export const bulkUpdateGrammarJlptHandler: RequestHandler = async (
  req,
  res,
) => {
  const result = grammarBulkJlptInputSchema.safeParse(req.body);
  if (!result.success) {
    throw badRequest(
      "Chọn từ 1 đến 20 mục ngữ pháp khác nhau và một cấp độ JLPT hợp lệ.",
    );
  }
  res.json(await bulkUpdateGrammarJlpt(result.data, req.user!.id));
};
