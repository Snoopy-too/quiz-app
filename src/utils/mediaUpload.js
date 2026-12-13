import { supabase } from "../supabaseClient";

const MIME_EXTENSIONS = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
};

const ALLOWED_EXTENSIONS_BY_MIME = {
  "image/jpeg": ["jpg", "jpeg"],
  "image/png": ["png"],
  "image/webp": ["webp"],
  "image/gif": ["gif"],
  "video/mp4": ["mp4", "m4v"],
  "video/webm": ["webm"],
  "video/quicktime": ["mov", "qt"],
};

const BUCKET_RULES = {
  "quiz-images": {
    allowedTypes: ["image/jpeg", "image/png", "image/webp", "image/gif"],
    maxSize: 5 * 1024 * 1024,
  },
  "quiz-videos": {
    allowedTypes: ["video/mp4", "video/webm", "video/quicktime"],
    maxSize: 50 * 1024 * 1024,
  },
  "quiz-gifs": {
    allowedTypes: ["image/gif"],
    maxSize: 10 * 1024 * 1024,
  },
  "user-avatars": {
    allowedTypes: ["image/jpeg", "image/png", "image/webp", "image/gif"],
    maxSize: 2 * 1024 * 1024,
  },
};

const validateMediaFile = (file, bucket, fallbackRuleKey) => {
  if (!file || typeof file !== "object") {
    throw new Error("No file provided.");
  }

  const rule = BUCKET_RULES[bucket] || BUCKET_RULES[fallbackRuleKey];
  if (!rule) {
    throw new Error("Unsupported upload bucket.");
  }

  if (!rule.allowedTypes.includes(file.type)) {
    throw new Error(`Unsupported file type: ${file.type || "unknown"}.`);
  }

  const rawName = typeof file.name === "string" ? file.name : "";
  const lastDot = rawName.lastIndexOf(".");
  const ext = lastDot > 0 ? rawName.slice(lastDot + 1).toLowerCase() : "";
  const allowedExts = ALLOWED_EXTENSIONS_BY_MIME[file.type] || [];
  if (!ext || !allowedExts.includes(ext)) {
    throw new Error("File extension does not match its content type.");
  }

  if (typeof file.size !== "number" || file.size <= 0 || file.size > rule.maxSize) {
    const maxMb = Math.round(rule.maxSize / (1024 * 1024));
    throw new Error(`File size must be between 1 byte and ${maxMb} MB.`);
  }
};

const generateRandomId = () => {
  const cryptoObj = typeof globalThis !== "undefined" ? globalThis.crypto : undefined;
  if (cryptoObj?.getRandomValues) {
    const bytes = new Uint8Array(16);
    cryptoObj.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  }
  return `${Math.random().toString(36).substring(2)}${Math.random().toString(36).substring(2)}`;
};

const getAuthenticatedUserId = async () => {
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user?.id) {
    throw new Error("Authentication required to upload media.");
  }
  return user.id;
};

/**
 * Resize and re-encode raster images before upload to optimize size and strip metadata.
 * Preserves GIF animation by passing GIFs through unchanged.
 */
const resizeImage = (file, maxDimension = 1200) => {
  if (file.type === "image/gif") {
    return Promise.resolve(file);
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = (event) => {
      const img = new Image();
      img.src = event.target.result;
      img.onload = () => {
        let width = img.width;
        let height = img.height;

        if (width > maxDimension || height > maxDimension) {
          if (width > height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }

        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, width, height);

        const outputType =
          file.type === "image/png"
            ? "image/png"
            : file.type === "image/webp"
              ? "image/webp"
              : "image/jpeg";
        const quality = outputType === "image/png" ? undefined : 0.8;

        canvas.toBlob((blob) => {
          if (!blob) {
            reject(new Error("Canvas is empty"));
            return;
          }

          const actualType = MIME_EXTENSIONS[blob.type] ? blob.type : outputType;
          const ext = MIME_EXTENSIONS[actualType] || "jpg";
          const baseName = file.name.replace(/\.[^/.]+$/, "") || "upload";

          const newFile = new File([blob], `${baseName}.${ext}`, {
            type: actualType,
            lastModified: Date.now(),
          });
          resolve(newFile);
        }, outputType, quality);
      };
      img.onerror = (error) => reject(error);
    };
    reader.onerror = (error) => reject(error);
  });
};

const uploadQuizMedia = async (file, bucket, defaultRuleKey, { resizeMaxDimension } = {}) => {
  validateMediaFile(file, bucket, defaultRuleKey);
  const userId = await getAuthenticatedUserId();
  const fileToUpload = resizeMaxDimension ? await resizeImage(file, resizeMaxDimension) : file;
  const fileExt = MIME_EXTENSIONS[fileToUpload.type];
  if (!fileExt) {
    throw new Error("Unsupported file type.");
  }

  const filePath = `${userId}/${generateRandomId()}_${Date.now()}.${fileExt}`;
  const { error } = await supabase.storage.from(bucket).upload(filePath, fileToUpload);
  if (error) throw error;

  const { data: urlData } = supabase.storage.from(bucket).getPublicUrl(filePath);
  return urlData.publicUrl;
};

/**
 * Upload image to Supabase Storage with Resize optimization
 */
export const uploadImage = async (file, bucket = "quiz-images") => {
  try {
    return await uploadQuizMedia(file, bucket, "quiz-images", { resizeMaxDimension: 1200 });
  } catch (error) {
    console.error("Error uploading image:", error);
    throw error;
  }
};

/**
 * Upload video to Supabase Storage
 */
export const uploadVideo = async (file, bucket = "quiz-videos") => {
  try {
    return await uploadQuizMedia(file, bucket, "quiz-videos");
  } catch (error) {
    console.error("Error uploading video:", error);
    throw error;
  }
};

/**
 * Upload GIF to Supabase Storage
 */
export const uploadGIF = async (file, bucket = "quiz-gifs") => {
  try {
    return await uploadQuizMedia(file, bucket, "quiz-gifs");
  } catch (error) {
    console.error("Error uploading GIF:", error);
    throw error;
  }
};

/**
 * Upload avatar to Supabase Storage
 */
export const uploadAvatar = async (file, userId) => {
  try {
    if (!userId) {
      throw new Error("User ID is required to upload avatar.");
    }
    validateMediaFile(file, "user-avatars", "user-avatars");

    const processedFile = await resizeImage(file, 512);
    const fileExt = MIME_EXTENSIONS[processedFile.type];
    if (!fileExt) {
      throw new Error("Unsupported avatar format.");
    }

    const filePath = `${userId}/avatar.${fileExt}`;
    const { error } = await supabase.storage
      .from("user-avatars")
      .upload(filePath, processedFile, { upsert: true });

    if (error) throw error;

    const { data: urlData } = supabase.storage
      .from("user-avatars")
      .getPublicUrl(filePath);

    return urlData.publicUrl;
  } catch (error) {
    console.error("Error uploading avatar:", error);
    throw error;
  }
};

/**
 * Delete file from storage
 */
export const deleteFile = async (url, bucket) => {
  try {
    if (!url || !bucket) return;

    const marker = `/object/public/${bucket}/`;
    const markerIndex = url.indexOf(marker);
    let filePath = "";

    if (markerIndex !== -1) {
      filePath = decodeURIComponent(url.slice(markerIndex + marker.length).split(/[?#]/)[0]);
    } else {
      filePath = url.split("/").pop()?.split(/[?#]/)[0] || "";
    }

    if (!filePath) return;

    const { error } = await supabase.storage.from(bucket).remove([filePath]);
    if (error) throw error;
  } catch (error) {
    console.error("Error deleting file:", error);
  }
};
