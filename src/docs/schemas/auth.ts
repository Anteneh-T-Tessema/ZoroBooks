/**
 * @swagger
 * components:
 *   schemas:
 *     LoginRequest:
 *       type: object
 *       required:
 *         - email
 *         - password
 *       properties:
 *         email:
 *           type: string
 *           format: email
 *           description: User's email address
 *           example: user@example.com
 *         password:
 *           type: string
 *           minLength: 8
 *           description: User's password
 *           example: securePassword123
 *     
 *     LoginResponse:
 *       type: object
 *       properties:
 *         success:
 *           type: boolean
 *           example: true
 *         token:
 *           type: string
 *           description: JWT authentication token
 *           example: eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
 *         user:
 *           $ref: '#/components/schemas/User'
 *         expiresIn:
 *           type: string
 *           description: Token expiration time
 *           example: 24h
 *     
 *     RegisterRequest:
 *       type: object
 *       required:
 *         - email
 *         - password
 *         - organizationName
 *       properties:
 *         email:
 *           type: string
 *           format: email
 *           description: User's email address
 *           example: newuser@example.com
 *         password:
 *           type: string
 *           minLength: 8
 *           description: User's password
 *           example: securePassword123
 *         organizationName:
 *           type: string
 *           minLength: 2
 *           maxLength: 100
 *           description: Name of the organization
 *           example: Acme Corporation
 *         role:
 *           type: string
 *           enum: [admin, accountant, user]
 *           default: admin
 *           description: User role in the organization
 *     
 *     User:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *           description: Unique user identifier
 *           example: 123e4567-e89b-12d3-a456-426614174000
 *         email:
 *           type: string
 *           format: email
 *           description: User's email address
 *           example: user@example.com
 *         role:
 *           type: string
 *           enum: [admin, accountant, user]
 *           description: User role in the organization
 *           example: admin
 *         organization:
 *           $ref: '#/components/schemas/Organization'
 *         createdAt:
 *           type: string
 *           format: date-time
 *           description: When the user was created
 *         updatedAt:
 *           type: string
 *           format: date-time
 *           description: When the user was last updated
 *     
 *     Organization:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *           description: Unique organization identifier
 *           example: 123e4567-e89b-12d3-a456-426614174000
 *         name:
 *           type: string
 *           description: Organization name
 *           example: Acme Corporation
 *         createdAt:
 *           type: string
 *           format: date-time
 *           description: When the organization was created
 *         updatedAt:
 *           type: string
 *           format: date-time
 *           description: When the organization was last updated
 */