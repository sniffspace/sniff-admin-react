/**
 * The photo rules every admin upload shares (owner, 3 Dec 2026: every module uploads a photo the way the new
 * system's space module does): the same types, size ceiling and words as the server's own check
 * (node-admin dogs.photo / spaces photo upload), so a photo is refused on the screen before it is sent.
 */
export const PHOTO_TYPES = Object.freeze(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
export const PHOTO_ACCEPT = 'image/jpeg,image/png,image/webp';
export const PHOTO_MAX_BYTES = 10 * 1024 * 1024;

/**
 * Why a chosen file cannot be used as a photo, in the server's words.
 *
 * @param {File} file - The file the person picked or dropped.
 * @returns {string | null} The message to show under the photo, or null when the file can be used.
 */
export function photoFileError(file: File): string | null {
  const name = file.name || '';
  const typeOk = PHOTO_TYPES.includes((file.type || '').toLowerCase()) && /\.(jpe?g|png|webp)$/i.test(name);
  // A double extension ("x.php.jpg") is how a script hides as a picture; the server refuses it too.
  if (!typeOk || /\.(?:php\d?|phtml|js|html?|svg|exe|bat|cmd|sh|ps1)\./i.test(name)) return 'Only JPG, PNG or WEBP images are allowed.';
  if (!file.size) return 'Please choose a photo to upload.';
  if (file.size > PHOTO_MAX_BYTES) return 'Photo must be 10 MB or less.';
  return null;
}
