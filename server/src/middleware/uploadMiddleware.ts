import type { NextFunction, Request, Response } from 'express';
import multer from 'multer';

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024, // 5 MB per file
    files: 5,
  },
  fileFilter(_req, file, cb) {
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      cb(
        new Error(
          'Unsupported file type. Only JPEG, PNG, WEBP images and PDF documents are allowed.'
        )
      );
      return;
    }
    cb(null, true);
  },
});

const uploadArray = upload.array('documents', 5);

/**
 * Multer middleware wrapper that returns clean 400 JSON responses on file errors.
 */
export function uploadProviderDocuments(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  uploadArray(req, res, (err: unknown) => {
    if (err) {
      const message =
        err instanceof Error ? err.message : 'File upload failed.';
      res.status(400).json({ message });
      return;
    }
    next();
  });
}
