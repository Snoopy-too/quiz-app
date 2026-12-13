/**
 * Sanitize user input to prevent XSS attacks
 * @param {string} input - The user input to sanitize
 * @returns {string} - Sanitized input
 */
export const sanitizeInput = (input) => {
    if (typeof input !== 'string') return input;

    // Remove HTML tags and script content
    return input
        .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
        .replace(/<\/?[a-zA-Z][^>]*>/g, '')
        .trim();
};

/**
 * Sanitize an external HTTPS URL (or optionally a safe root-relative path).
 * Rejects non-HTTPS protocols, protocol-relative paths, quotes, parentheses,
 * backslashes, and control characters.
 * @param {string} rawUrl - Raw URL string
 * @param {Object} [options] - Sanitization options
 * @param {boolean} [options.allowRelative=false] - Allow safe root-relative paths starting with '/'
 * @returns {string} - Sanitized URL string or empty string if invalid
 */
const hasDisallowedUrlChars = (value) => {
    for (let i = 0; i < value.length; i += 1) {
        const code = value.charCodeAt(i);
        if (code <= 0x1f || code === 0x7f) return true;
        const ch = value[i];
        if (ch === '"' || ch === "'" || ch === '(' || ch === ')' || ch === '\\') {
            return true;
        }
    }
    return false;
};

export const sanitizeHttpsUrl = (rawUrl, { allowRelative = false } = {}) => {
    if (typeof rawUrl !== 'string') return '';

    const trimmed = rawUrl.trim();
    if (!trimmed) return '';

    if (hasDisallowedUrlChars(trimmed)) return '';

    if (allowRelative && trimmed.startsWith('/')) {
        if (trimmed.startsWith('//') || /\s/.test(trimmed)) {
            return '';
        }
        return trimmed;
    }

    try {
        const parsed = new URL(trimmed);
        if (parsed.protocol !== 'https:' || !parsed.hostname) {
            return '';
        }
        if (hasDisallowedUrlChars(parsed.href)) {
            return '';
        }
        return parsed.href;
    } catch {
        return '';
    }
};

/**
 * Validate and sanitize quiz title
 * @param {string} title - Quiz title
 * @returns {string} - Sanitized title
 */
export const sanitizeQuizTitle = (title) => {
    const sanitized = sanitizeInput(title);
    // Limit length to prevent abuse
    return sanitized.substring(0, 200);
};

/**
 * Validate and sanitize question text
 * @param {string} questionText - Question text
 * @returns {string} - Sanitized question text
 */
export const sanitizeQuestionText = (questionText) => {
    const sanitized = sanitizeInput(questionText);
    // Limit length
    return sanitized.substring(0, 500);
};

/**
 * Validate and sanitize option text
 * @param {string} optionText - Option text
 * @returns {string} - Sanitized option text
 */
export const sanitizeOptionText = (optionText) => {
    const sanitized = sanitizeInput(optionText);
    // Limit length
    return sanitized.substring(0, 200);
};

/**
 * Validate file upload
 * @param {File} file - File to validate
 * @param {Object} options - Validation options
 * @returns {Object} - {valid: boolean, error: string}
 */
export const validateFileUpload = (file, options = {}) => {
    const {
        maxSize = 10 * 1024 * 1024, // 10MB default
        allowedTypes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'video/mp4', 'video/webm']
    } = options;

    if (!file) {
        return { valid: false, error: 'No file provided' };
    }

    if (file.size > maxSize) {
        return { valid: false, error: `File size exceeds ${maxSize / (1024 * 1024)}MB limit` };
    }

    if (!allowedTypes.includes(file.type)) {
        return { valid: false, error: 'File type not allowed' };
    }

    return { valid: true, error: null };
};
