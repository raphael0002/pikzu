import { createHash } from 'node:crypto';
import { Injectable, ServiceUnavailableException, UnprocessableEntityException } from '@nestjs/common';
import { AppConfig } from '../config/config.module.js';

/** Where an image lives: product photos, a person's profile photo, a shop's logo. */
/** `banner` is admin-only (sponsor banners; checked in MediaController). */
export const IMAGE_PURPOSES = ['listing', 'avatar', 'shop', 'chat', 'support', 'banner'] as const;
export type ImagePurpose = (typeof IMAGE_PURPOSES)[number];

/** Signed-upload parameters for one direct app → Cloudinary upload. */
export interface SignedImageUpload {
  cloudName: string;
  apiKey: string;
  timestamp: number;
  folder: string;
  signature: string;
  uploadUrl: string;
  /** Signed: Cloudinary rejects any other format. */
  allowedFormats: string;
  /** Signed incoming transformation: stored originals never exceed 2560 px on the long edge. */
  transformation: string;
}

const ALLOWED_FORMATS = 'jpg,png,webp,heic,avif';
const INCOMING_LIMIT = 'c_limit,w_2560,h_2560';

/**
 * Cloudinary for product photos and avatars. The API only signs: images go straight from the phone
 * to Cloudinary (our servers never touch image bytes), and the secret never leaves this process.
 * Each signature pins the upload into `pikzu/<purpose>/<userId>`, so a stored URL proves who
 * uploaded it; [assertOwned] checks exactly that before any URL is saved.
 */
@Injectable()
export class CloudinaryImages {
  constructor(private readonly config: AppConfig) {}

  private get account() {
    const {
      CLOUDINARY_CLOUD_NAME: cloudName,
      CLOUDINARY_API_KEY: apiKey,
      CLOUDINARY_API_SECRET: secret,
    } = this.config.env;
    if (!cloudName || !apiKey || !secret) {
      throw new ServiceUnavailableException({
        message: 'Photo uploads are not configured',
        code: 'IMAGES_UNAVAILABLE',
      });
    }
    return { cloudName, apiKey, secret };
  }

  sign(userId: string, purpose: ImagePurpose, now = Date.now()): SignedImageUpload {
    const { cloudName, apiKey, secret } = this.account;
    const folder = `pikzu/${purpose}/${userId}`;
    const timestamp = Math.floor(now / 1000);
    // Cloudinary: SHA-1 over the alphabetically sorted signed params, then the secret.
    const signature = createHash('sha1')
      .update(
        `allowed_formats=${ALLOWED_FORMATS}&folder=${folder}&timestamp=${timestamp}&transformation=${INCOMING_LIMIT}${secret}`,
      )
      .digest('hex');
    return {
      cloudName,
      apiKey,
      timestamp,
      folder,
      signature,
      uploadUrl: `https://api.cloudinary.com/v1_1/${cloudName}/image/upload`,
      allowedFormats: ALLOWED_FORMATS,
      transformation: INCOMING_LIMIT,
    };
  }

  /** True only for our cloud's delivery URL inside this user's folder for this purpose. */
  isOwned(url: string, userId: string, purpose: ImagePurpose): boolean {
    const cloud = this.config.env.CLOUDINARY_CLOUD_NAME;
    if (!cloud) return false;
    const prefix = `https://res.cloudinary.com/${cloud}/image/upload/`;
    if (!url.startsWith(prefix) || url.length > 400) return false;
    const path = url.slice(prefix.length).replace(/^v\d+\//, '');
    const owned = new RegExp(
      `^pikzu/${purpose}/${escapeRegex(userId)}/[A-Za-z0-9_.\\-/]+\\.(jpe?g|png|webp|heic|heif|avif)$`,
      'i',
    );
    return owned.test(path) && !path.includes('..');
  }

  assertOwned(urls: string[], userId: string, purpose: ImagePurpose): void {
    if (urls.some((u) => !this.isOwned(u, userId, purpose))) {
      throw new UnprocessableEntityException({
        message: 'Upload photos through Pikzu, then try again',
        code: 'IMAGE_NOT_OWNED',
      });
    }
  }
}

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
