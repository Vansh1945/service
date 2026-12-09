const { z } = require('zod');

// Schema for MongoDB ObjectId
const objectIdSchema = z.string().refine((val) => {
  return /^[0-9a-fA-F]{24}$/.test(val);
}, {
  message: "Invalid ObjectId format"
});

// Parameter Validation Schemas
const idParamSchema = z.object({ id: objectIdSchema });
const bookingIdParamSchema = z.object({ bookingId: objectIdSchema });
const providerIdParamSchema = z.object({ providerId: objectIdSchema });
const userIdParamSchema = z.object({ userId: objectIdSchema });
const feedbackIdParamSchema = z.object({ feedbackId: objectIdSchema });
const complaintIdParamSchema = z.object({ complaintId: objectIdSchema });
const zoneIdParamSchema = z.object({ zoneId: objectIdSchema });
const serviceIdParamSchema = z.object({ serviceId: objectIdSchema });
const couponIdParamSchema = z.object({ couponId: objectIdSchema });
const addressIdParamSchema = z.object({ addressId: objectIdSchema });
const roomIdParamSchema = z.object({ roomId: objectIdSchema });

// Universal Pagination Query Schema
const paginationSchema = z.object({
  page: z.union([z.number(), z.string()]).optional().transform(val => {
    if (val === undefined || val === null || val === '') return 1;
    const num = Number(val);
    return isNaN(num) || num < 1 ? 1 : Math.floor(num);
  }),
  limit: z.union([z.number(), z.string()]).optional().transform(val => {
    if (val === undefined || val === null || val === '') return 10;
    const num = Number(val);
    if (isNaN(num) || num < 1) return 10;
    return Math.min(Math.floor(num), 100);
  })
}).passthrough();

// Middleware factory for validation
const validate = (location, schema) => {
  return async (req, res, next) => {
    try {
      const parsed = await schema.parseAsync(req[location]);
      req[location] = parsed; // Replace with validated/parsed data
      next();
    } catch (error) {
      if (error instanceof z.ZodError) {
        const formattedErrors = {};
        const messages = [];
        const errorsList = error.errors || error.issues || [];
        errorsList.forEach((err) => {
          const path = err.path ? err.path.join('.') : 'field';
          if (!formattedErrors[path]) {
            formattedErrors[path] = [];
          }
          formattedErrors[path].push(err.message || 'Validation error');
          if (err.message && !messages.includes(err.message)) {
            messages.push(err.message);
          }
        });
        const errorMessage = messages.length > 0 ? messages.join('. ') : "Validation failed";
        console.log("❌ Zod Validation Failed:", JSON.stringify(formattedErrors, null, 2));
        return res.status(400).json({
          success: false,
          message: errorMessage,
          error: {
            code: "VALIDATION_ERROR",
            details: formattedErrors
          },
          errors: formattedErrors
        });
      }
      next(error);
    }
  };
};

const validateBody = (schema) => validate('body', schema);
const validateQuery = (schema) => validate('query', schema);
const validateParams = (schema) => validate('params', schema);

// Chat Schemas
const createRoomSchema = z.object({
  roomType: z.enum(['provider_customer', 'customer_admin', 'provider_admin', 'complaint_admin']).optional(),
  bookingId: objectIdSchema.optional().nullable().or(z.literal('')),
  complaintId: objectIdSchema.optional().nullable().or(z.literal('')),
  customerId: objectIdSchema.optional().nullable().or(z.literal('')),
  providerId: objectIdSchema.optional().nullable().or(z.literal(''))
});

const sendMessageSchema = z.object({
  roomId: objectIdSchema,
  messageType: z.enum(['text', 'image', 'file', 'audio', 'video', 'system']).optional(),
  content: z.string().optional(),
  fileUrl: z.string().url().optional().or(z.string().optional()).or(z.literal('')),
  replyTo: objectIdSchema.optional().nullable()
});

const markSeenSchema = z.object({
  roomId: objectIdSchema
});

const typingStatusSchema = z.object({
  roomId: objectIdSchema,
  isTyping: z.boolean().optional()
});

const deleteMessageForMeSchema = z.object({
  roomId: objectIdSchema,
  messageId: objectIdSchema
});

// Contact Schemas
const submitContactSchema = z.object({
  name: z.string().min(1, "Name is required").max(100),
  email: z.string().email("Invalid email address"),
  phone: z.string().optional().or(z.literal('')),
  subject: z.string().min(1, "Subject is required").max(200),
  message: z.string().min(1, "Message is required")
});

const replyToContactSchema = z.object({
  message: z.string().min(1, "Reply message is required")
});

// Question Schemas
const createQuestionSchema = z.object({
  questionText: z.string().min(1, "Question text is required"),
  options: z.array(z.string()).min(2, "Questions must have between 2-5 options").max(5),
  correctAnswer: z.number().int().nonnegative(),
  category: z.string().min(1, "Category is required")
});

const updateQuestionSchema = z.object({
  questionText: z.string().optional(),
  options: z.array(z.string()).min(2, "Questions must have between 2-5 options").max(5).optional(),
  correctAnswer: z.number().int().nonnegative().optional(),
  category: z.union([z.string(), z.record(z.any())]).optional(),
  isActive: z.boolean().optional()
});

const createBulkQuestionsSchema = z.object({
  questions: z.array(createQuestionSchema).min(1, "Questions array must not be empty")
});

// Referral Schemas
const updateReferralSettingsSchema = z.object({
  referralProgramPaused: z.boolean().optional(),
  customerRewardType: z.string().optional(),
  customerRewardAmount: z.number().optional(),
  referredRewardType: z.string().optional(),
  referredRewardAmount: z.number().optional(),
  providerRewardType: z.string().optional(),
  providerRewardAmount: z.number().optional(),
  referredProviderRewardType: z.string().optional(),
  referredProviderRewardAmount: z.number().optional(),
  referralExpiryDays: z.number().optional(),
  referralLimitPerUser: z.number().optional(),
  customerReferralEligibilityBookings: z.number().optional(),
  providerReferralEligibilityBookings: z.number().optional(),
  dailyReferralLimitPerUser: z.number().optional(),
  monthlyReferralLimitPerUser: z.number().optional(),
  systemReferralOwner: z.string().optional()
}).catchall(z.any());

const addMilestoneSchema = z.object({
  bookingsCount: z.union([z.number(), z.string()]).transform(val => Number(val)),
  rewardAmount: z.union([z.number(), z.string()]).transform(val => Number(val)),
  description: z.string().optional()
});

const releaseHeldRewardSchema = z.object({
  referralId: objectIdSchema
});

const rejectReferralSchema = z.object({
  referralId: objectIdSchema,
  reason: z.string().max(300).optional()
});

// Surge Schemas
const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
const timeRegex = /^([01]?[0-9]|2[0-3]):[0-5][0-9]$/;

const createSurgeRuleSchema = z.object({
  chargeType: z.enum(['rain', 'traffic', 'night', 'demand', 'festival', 'custom', 'visiting', 'platform']),
  scope: z.enum(['global', 'zone']),
  zoneId: z.union([objectIdSchema, z.literal('')]).optional().nullable(),
  mode: z.enum(['flat', 'percentage', 'multiplier']),
  value: z.number().nonnegative(),
  startTime: z.string().regex(timeRegex, "Start time must be in HH:MM format").optional().nullable().or(z.literal('')),
  endTime: z.string().regex(timeRegex, "End time must be in HH:MM format").optional().nullable().or(z.literal('')),
  effectiveFrom: z.string().regex(dateRegex, "Invalid date format (must be YYYY-MM-DD)").optional().nullable().or(z.literal('')),
  effectiveUntil: z.string().regex(dateRegex, "Invalid date format (must be YYYY-MM-DD)").optional().nullable().or(z.literal('')),
  daysOfWeek: z.array(z.number().int().min(0).max(6)).optional().nullable(),
  maxBookingValue: z.number().optional().nullable(),
  active: z.boolean().optional()
}).refine(data => {
  if (data.effectiveFrom && data.effectiveUntil && data.effectiveFrom !== '' && data.effectiveUntil !== '') {
    return data.effectiveUntil >= data.effectiveFrom;
  }
  return true;
}, {
  message: "effectiveUntil must be on or after effectiveFrom",
  path: ["effectiveUntil"]
});

const updateSurgeRuleSchema = z.object({
  chargeType: z.enum(['rain', 'traffic', 'night', 'demand', 'festival', 'custom', 'visiting', 'platform']).optional(),
  scope: z.enum(['global', 'zone']).optional(),
  zoneId: z.union([objectIdSchema, z.literal('')]).optional().nullable(),
  mode: z.enum(['flat', 'percentage', 'multiplier']).optional(),
  value: z.number().nonnegative().optional(),
  startTime: z.string().regex(timeRegex, "Start time must be in HH:MM format").optional().nullable().or(z.literal('')),
  endTime: z.string().regex(timeRegex, "End time must be in HH:MM format").optional().nullable().or(z.literal('')),
  effectiveFrom: z.string().regex(dateRegex, "Invalid date format (must be YYYY-MM-DD)").optional().nullable().or(z.literal('')),
  effectiveUntil: z.string().regex(dateRegex, "Invalid date format (must be YYYY-MM-DD)").optional().nullable().or(z.literal('')),
  daysOfWeek: z.array(z.number().int().min(0).max(6)).optional().nullable(),
  maxBookingValue: z.number().optional().nullable(),
  active: z.boolean().optional()
}).refine(data => {
  if (data.effectiveFrom && data.effectiveUntil && data.effectiveFrom !== '' && data.effectiveUntil !== '') {
    return data.effectiveUntil >= data.effectiveFrom;
  }
  return true;
}, {
  message: "effectiveUntil must be on or after effectiveFrom",
  path: ["effectiveUntil"]
});

// Zone Schemas
const createZoneSchema = z.object({
  name: z.string().min(1, "Name is required"),
  polygon: z.object({
    type: z.string().optional(),
    coordinates: z.array(z.array(z.array(z.number())))
  }),
  priority: z.number().optional(),
  status: z.string().optional(),
  serviceRadius: z.number().optional(),
  maxProviders: z.number().optional(),
  description: z.string().optional(),
  city: z.string().optional(),
  zoneLevel: z.enum(['city', 'service', 'local', 'micro']).optional(),
  parentZone: z.union([objectIdSchema, z.literal(''), z.null()]).optional(),
  adjacentZones: z.array(objectIdSchema).optional()
});

const updateZoneSchema = createZoneSchema.partial();

const resolveZoneByCoordinatesSchema = z.object({
  lat: z.number(),
  lng: z.number()
});

// Commission Schemas
const createCommissionRuleSchema = z.object({
  name: z.string().min(1, "Name is required"),
  description: z.string().optional().nullable(),
  type: z.enum(['percentage', 'fixed']),
  value: z.number().nonnegative(),
  applyTo: z.enum(['all', 'performanceScore', 'specificProvider', 'specificService', 'specificCategory']),
  performanceScore: z.enum(['bronze', 'silver', 'gold', 'platinum']).optional().nullable(),
  specificProvider: z.union([objectIdSchema, z.literal(''), z.null()]).optional(),
  specificService: z.union([objectIdSchema, z.literal(''), z.null()]).optional(),
  specificCategory: z.union([objectIdSchema, z.literal(''), z.null()]).optional(),
  zoneId: z.union([objectIdSchema, z.literal(''), z.null()]).optional(),
  conditionType: z.enum(['none', 'rating', 'performanceScore']).optional(),
  ratingMin: z.number().min(0).max(5).optional().nullable(),
  ratingMax: z.number().min(0).max(5).optional().nullable(),
  evaluationPeriodDays: z.number().positive().optional(),
  minimumRatings: z.number().nonnegative().optional(),
  priority: z.number().optional(),
  effectiveFrom: z.string().datetime().or(z.string()).optional().nullable(),
  effectiveUntil: z.string().datetime().or(z.string()).optional().nullable()
}).passthrough();

const updateCommissionRuleSchema = createCommissionRuleSchema.partial();

// Notification Schemas
const saveTokenSchema = z.object({
  token: z.string().min(100).max(500),
  deviceId: z.union([z.string(), z.number()]).optional(),
  platform: z.string().optional(),
  appVersion: z.string().optional()
});

const removeTokenSchema = z.object({
  token: z.string()
});

const sendBroadcastSchema = z.object({
  campaignName: z.string().max(120).optional(),
  channels: z.array(z.enum(['in_app', 'push', 'email', 'sms'])).min(1).optional(),
  audience: z.enum(['all', 'customer', 'provider', 'selected']).optional(),
  targetRole: z.enum(['all', 'customer', 'provider', 'selected']).optional(),
  selectedUserIds: z.array(z.string()).optional(),
  title: z.string().min(1),
  body: z.string().optional(),
  message: z.string().optional(),
  emailSubject: z.string().max(200).optional(),
  ctaText: z.string().max(60).optional(),
  imageUrl: z.string().optional().nullable(),
  smsTemplateId: z.string().max(100).optional(),
  smsSenderId: z.string().max(20).optional(),
  url: z.string().optional(),
  type: z.string().optional(),
  scheduledFor: z.string().optional().nullable(),
  scheduledTime: z.string().optional().nullable(),
  sendNow: z.boolean().optional(),
  city: z.string().optional(),
  targetCity: z.string().optional(),
  providerCategory: z.string().optional(),
  targetProviderCategory: z.string().optional(),
  providerStatus: z.string().optional(),
  subscriptionStatus: z.string().optional(),
  minBookings: z.number().optional(),
  targetZones: z.array(z.string()).optional()
});

const testBroadcastSchema = z.object({
  channels: z.array(z.enum(['in_app', 'push', 'email', 'sms'])).min(1),
  title: z.string().min(1),
  body: z.string().min(1),
  emailSubject: z.string().optional(),
  ctaText: z.string().optional(),
  imageUrl: z.string().optional().nullable(),
  url: z.string().optional(),
  testEmail: z.string().email().optional().or(z.literal('')),
  testPhone: z.string().optional(),
  smsTemplateId: z.string().optional(),
  smsSenderId: z.string().optional()
});

const marketingUnsubscribeSchema = z.object({
  channel: z.enum(['all', 'email', 'sms', 'push', 'promotional']).optional(),
  token: z.string().optional()
});

const updateNotificationSchema = z.object({
  title: z.string().optional(),
  message: z.string().optional(),
  url: z.string().optional(),
  scheduledTime: z.string().optional().nullable(),
  targetZones: z.array(z.string()).optional()
});

const createTemplateSchema = z.object({
  eventId: z.string().min(1),
  title: z.string().min(1),
  message: z.string().min(1),
  targetAudience: z.record(z.any()).optional()
});

const updateTemplateSchema = createTemplateSchema.partial();

const userProfileUpdateSchema = z.object({
  name: z.string().optional(),
  phone: z.string().optional(),
  email: z.string().email().optional(),
  bio: z.string().optional()
}).passthrough();

const favoriteProviderToggleSchema = z.object({
  providerId: objectIdSchema
}).passthrough();

const savedAddressSchema = z.object({
  title: z.string().optional(),
  addressLine1: z.string().optional(),
  addressLine2: z.string().optional(),
  city: z.string().optional(),
  state: z.string().optional(),
  pincode: z.string().optional(),
  latitude: z.number().optional(),
  longitude: z.number().optional(),
  isDefault: z.boolean().optional()
}).passthrough();

const anyBodySchema = z.any();

module.exports = {
  objectIdSchema,
  idParamSchema,
  bookingIdParamSchema,
  providerIdParamSchema,
  userIdParamSchema,
  feedbackIdParamSchema,
  complaintIdParamSchema,
  zoneIdParamSchema,
  serviceIdParamSchema,
  couponIdParamSchema,
  addressIdParamSchema,
  roomIdParamSchema,
  paginationSchema,
  validateBody,
  validateQuery,
  validateParams,
  anyBodySchema,
  userProfileUpdateSchema,
  favoriteProviderToggleSchema,
  savedAddressSchema,
  // Chat
  createRoomSchema,
  sendMessageSchema,
  markSeenSchema,
  typingStatusSchema,
  deleteMessageForMeSchema,
  // Contact
  submitContactSchema,
  replyToContactSchema,
  // Question
  createQuestionSchema,
  updateQuestionSchema,
  createBulkQuestionsSchema,
  // Referral
  updateReferralSettingsSchema,
  addMilestoneSchema,
  releaseHeldRewardSchema,
  rejectReferralSchema,
  // Surge
  createSurgeRuleSchema,
  updateSurgeRuleSchema,
  // Zone
  createZoneSchema,
  updateZoneSchema,
  resolveZoneByCoordinatesSchema,
  // Commission
  createCommissionRuleSchema,
  updateCommissionRuleSchema,
  // Notification
  saveTokenSchema,
  removeTokenSchema,
  sendBroadcastSchema,
  testBroadcastSchema,
  marketingUnsubscribeSchema,
  updateNotificationSchema,
  createTemplateSchema,
  updateTemplateSchema
};

