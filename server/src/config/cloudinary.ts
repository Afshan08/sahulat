import { v2 as cloudinary } from 'cloudinary';
import type { IProviderDocument } from '../models/Provider.js';

export function isCloudinaryConfigured(): boolean {
  return Boolean(
    process.env.CLOUDINARY_CLOUD_NAME?.trim() &&
      process.env.CLOUDINARY_API_KEY?.trim() &&
      process.env.CLOUDINARY_API_SECRET?.trim()
  );
}

function configureCloudinary(): void {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME?.trim(),
    api_key: process.env.CLOUDINARY_API_KEY?.trim(),
    api_secret: process.env.CLOUDINARY_API_SECRET?.trim(),
  });
}

/**
 * Uploads an in-memory Multer file buffer to Cloudinary and returns stored metadata.
 */
export async function uploadDocumentToCloudinary(
  file: Express.Multer.File
): Promise<IProviderDocument> {
  if (!isCloudinaryConfigured()) {
    throw new Error(
      'Cloudinary is not configured. Add CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET to server/.env.'
    );
  }

  configureCloudinary();

  return new Promise<IProviderDocument>((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: 'sahulat/provider-docs',
        resource_type: 'auto',
      },
      (error, result) => {
        if (error || !result) {
          reject(error || new Error('Cloudinary upload returned no result.'));
          return;
        }

        resolve({
          url: result.secure_url,
          publicId: result.public_id,
          originalName: file.originalname,
          mimeType: file.mimetype,
          uploadedAt: new Date(),
        });
      }
    );

    stream.end(file.buffer);
  });
}
