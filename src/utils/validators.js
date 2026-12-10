import { CATEGORIES } from '../domain/constants.js';
import { ValidationError } from '../domain/errors.js';

export const isEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v || '');

export const DEFAULT_STUDENT_DOMAINS = [
  '.edu',
  '.edu.pk',
  '.ac.uk',
  '.edu.au',
  '.ac.in',
  '.edu.cn',
  '.edu.sg',
  '.ac.nz',
  '.edu.my',
  '.edu.sa',
  '.edu.tr',
];

export function isStudentEmail(email, allowed = DEFAULT_STUDENT_DOMAINS) {
  if (!isEmail(email)) return false;
  const domain = email.trim().toLowerCase().split('@')[1] || '';
  return allowed.some((entry) => {
    const clean = entry.trim().toLowerCase();
    if (!clean) return false;
    return clean.startsWith('.') ? domain.endsWith(clean) && domain.length > clean.length : domain === clean;
  });
}

// Every validator returns an object of field -> message. Empty object = valid.
export function validateRegister({ name, email, password, studentOnly = true, allowedStudentDomains = DEFAULT_STUDENT_DOMAINS }) {
  const f = {};
  if (!name || name.trim().length < 2) f.name = 'Enter your full name.';
  if (!isEmail(email)) f.email = 'Enter a valid email address.';
  else if (studentOnly && !isStudentEmail(email, allowedStudentDomains)) {
    f.email = 'Use your university/student email address (e.g. .edu or .edu.pk).';
  }
  if (!password || password.length < 6) f.password = 'Use at least 6 characters.';
  return f;
}

export function validateTask(d) {
  const f = {};
  const reward = Number(d.reward);
  const estimatedHours = Number(d.estimatedHours);
  if (!d.title || d.title.trim().length < 5) f.title = 'Give the task a title of at least 5 characters.';
  if (!d.description || d.description.trim().length < 20) f.description = 'Describe the task in at least 20 characters.';
  if (!CATEGORIES.includes(d.category)) f.category = 'Choose a category.';
  if (!d.deliverables || d.deliverables.trim().length < 5) f.deliverables = 'Say what you expect to receive.';
  if (!d.acceptanceCriteria || d.acceptanceCriteria.trim().length < 10) {
    f.acceptanceCriteria = 'Describe how the requester will decide the work is complete (10+ characters).';
  }
  if (!Number.isInteger(estimatedHours) || estimatedHours < 1 || estimatedHours > 160) {
    f.estimatedHours = 'Enter an estimate from 1 to 160 hours.';
  }
  if (!Number.isInteger(reward) || reward < 1 || reward > 100) f.reward = 'Enter a whole number from 1 to 100.';
  if (!d.deadline) f.deadline = 'Choose a deadline.';
  else if (d.deadline < new Date().toISOString().slice(0, 10)) f.deadline = 'The deadline cannot be in the past.';
  return f;
}

export const validateApplication = (message) =>
  !message || message.trim().length < 10 ? { message: 'Tell the requester why you are a good fit (10+ characters).' } : {};

export const validateSubmission = ({ text }) =>
  !text || text.trim().length < 10 ? { text: 'Describe what you are delivering (10+ characters).' } : {};

export const validateReview = ({ rating }) =>
  !Number.isInteger(rating) || rating < 1 || rating > 5 ? { rating: 'Choose 1 to 5 stars.' } : {};

export function validateEvidenceLink(link = '') {
  const value = (link || '').trim();
  if (!value) return {};
  if (value.length > 2048) return { evidenceLink: 'Evidence links must be 2048 characters or less.' };
  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Unsupported protocol.');
  } catch {
    return { evidenceLink: 'Enter a valid http:// or https:// link.' };
  }
  return {};
}

// Throws a ValidationError if there are any problems.
export function assertValid(fields) {
  if (Object.keys(fields).length) throw new ValidationError(undefined, fields);
}

export const FILE_LIMITS = { maxFiles: 30, maxFileMB: 25, maxTotalMB: 100 };

// Checks the files a provider wants to attach.
export function validateFiles(files = []) {
  const { maxFiles, maxFileMB, maxTotalMB } = FILE_LIMITS;
  if (files.length > maxFiles) return { files: `You can attach up to ${maxFiles} files.` };
  const big = files.find((f) => f.size > maxFileMB * 1024 * 1024);
  if (big) return { files: `"${big.name}" is larger than ${maxFileMB} MB.` };
  const total = files.reduce((sum, f) => sum + f.size, 0);
  if (total > maxTotalMB * 1024 * 1024) return { files: `All files together must be under ${maxTotalMB} MB.` };
  return {};
}
