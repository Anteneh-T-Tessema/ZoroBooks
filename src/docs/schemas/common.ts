/**
 * @swagger
 * components:
 *   schemas:
 *     Error:
 *       type: object
 *       properties:
 *         error:
 *           type: object
 *           properties:
 *             code:
 *               type: string
 *               description: Error code for programmatic handling
 *               example: VALIDATION_ERROR
 *             message:
 *               type: string
 *               description: Human-readable error message
 *               example: Invalid input data provided
 *             details:
 *               type: object
 *               description: Additional error details
 *               example: { field: "email", reason: "Invalid format" }
 *             timestamp:
 *               type: string
 *               format: date-time
 *               description: When the error occurred
 *               example: "2024-01-15T10:30:00Z"
 *             requestId:
 *               type: string
 *               description: Unique request identifier for tracking
 *               example: req_123e4567-e89b-12d3-a456-426614174000
 *             path:
 *               type: string
 *               description: API path where error occurred
 *               example: /api/journal
 *             method:
 *               type: string
 *               description: HTTP method used
 *               example: POST
 *     
 *     SuccessResponse:
 *       type: object
 *       properties:
 *         success:
 *           type: boolean
 *           example: true
 *         message:
 *           type: string
 *           example: Operation completed successfully
 *         timestamp:
 *           type: string
 *           format: date-time
 *           example: "2024-01-15T10:30:00Z"
 *     
 *     PaginationMeta:
 *       type: object
 *       properties:
 *         page:
 *           type: integer
 *           minimum: 1
 *           description: Current page number
 *           example: 1
 *         limit:
 *           type: integer
 *           minimum: 1
 *           maximum: 100
 *           description: Number of items per page
 *           example: 20
 *         total:
 *           type: integer
 *           minimum: 0
 *           description: Total number of items
 *           example: 150
 *         totalPages:
 *           type: integer
 *           minimum: 0
 *           description: Total number of pages
 *           example: 8
 *         hasNext:
 *           type: boolean
 *           description: Whether there are more pages
 *           example: true
 *         hasPrev:
 *           type: boolean
 *           description: Whether there are previous pages
 *           example: false
 *     
 *     DateRange:
 *       type: object
 *       properties:
 *         startDate:
 *           type: string
 *           format: date
 *           description: Start date for the range
 *           example: "2024-01-01"
 *         endDate:
 *           type: string
 *           format: date
 *           description: End date for the range
 *           example: "2024-01-31"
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
 *           description: User email address
 *           example: user@example.com
 *         role:
 *           type: string
 *           enum: [admin, accountant, user]
 *           description: User role in the organization
 *           example: accountant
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
 *   parameters:
 *     OrganizationId:
 *       name: organizationId
 *       in: path
 *       required: true
 *       schema:
 *         type: string
 *         format: uuid
 *       description: Organization identifier
 *     
 *     Page:
 *       name: page
 *       in: query
 *       schema:
 *         type: integer
 *         minimum: 1
 *         default: 1
 *       description: Page number for pagination
 *     
 *     Limit:
 *       name: limit
 *       in: query
 *       schema:
 *         type: integer
 *         minimum: 1
 *         maximum: 100
 *         default: 20
 *       description: Number of items per page
 *     
 *     StartDate:
 *       name: startDate
 *       in: query
 *       schema:
 *         type: string
 *         format: date
 *       description: Start date for filtering
 *     
 *     EndDate:
 *       name: endDate
 *       in: query
 *       schema:
 *         type: string
 *         format: date
 *       description: End date for filtering
 *   
 *   responses:
 *     BadRequest:
 *       description: Bad request - invalid input
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/Error'
 *     
 *     Unauthorized:
 *       description: Unauthorized - authentication required
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/Error'
 *     
 *     Forbidden:
 *       description: Forbidden - insufficient permissions
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/Error'
 *     
 *     NotFound:
 *       description: Resource not found
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/Error'
 *     
 *     UnprocessableEntity:
 *       description: Unprocessable entity - business logic error
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/Error'
 *     
 *     TooManyRequests:
 *       description: Too many requests - rate limit exceeded
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/Error'
 *     
 *     InternalServerError:
 *       description: Internal server error
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/Error'
 */