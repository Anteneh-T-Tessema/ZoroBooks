/**
 * @swagger
 * components:
 *   schemas:
 *     JournalEntry:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *           description: Unique journal entry identifier
 *           example: 123e4567-e89b-12d3-a456-426614174000
 *         description:
 *           type: string
 *           description: Description of the journal entry
 *           example: Service revenue from client
 *         entryDate:
 *           type: string
 *           format: date
 *           description: Date of the journal entry
 *           example: "2024-01-15"
 *         status:
 *           type: string
 *           enum: [DRAFT, POSTED, REVERSED]
 *           description: Status of the journal entry
 *           example: POSTED
 *         entryType:
 *           type: string
 *           enum: [MANUAL, BANK_IMPORT, ADJUSTMENT]
 *           description: Type of journal entry
 *           example: MANUAL
 *         referenceNumber:
 *           type: string
 *           description: Reference number for audit trail
 *           example: JE-2024-001
 *         reversalEntryId:
 *           type: string
 *           format: uuid
 *           description: ID of reversal entry if this entry was reversed
 *           nullable: true
 *         lines:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/JournalEntryLine'
 *         createdAt:
 *           type: string
 *           format: date-time
 *           description: When the entry was created
 *         updatedAt:
 *           type: string
 *           format: date-time
 *           description: When the entry was last updated
 *     
 *     JournalEntryLine:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *           description: Unique line identifier
 *           example: 123e4567-e89b-12d3-a456-426614174000
 *         accountId:
 *           type: string
 *           format: uuid
 *           description: Account ID for this line
 *           example: 123e4567-e89b-12d3-a456-426614174000
 *         account:
 *           $ref: '#/components/schemas/ChartOfAccount'
 *         debit:
 *           type: number
 *           format: decimal
 *           minimum: 0
 *           description: Debit amount (0 if credit entry)
 *           example: 1500.00
 *         credit:
 *           type: number
 *           format: decimal
 *           minimum: 0
 *           description: Credit amount (0 if debit entry)
 *           example: 0.00
 *         description:
 *           type: string
 *           description: Line-specific description
 *           example: Cash received from client
 *     
 *     CreateJournalEntryRequest:
 *       type: object
 *       required:
 *         - description
 *         - lines
 *       properties:
 *         description:
 *           type: string
 *           minLength: 1
 *           maxLength: 500
 *           description: Description of the journal entry
 *           example: Service revenue from client
 *         entryDate:
 *           type: string
 *           format: date
 *           description: Date of the journal entry (defaults to today)
 *           example: "2024-01-15"
 *         referenceNumber:
 *           type: string
 *           maxLength: 50
 *           description: Reference number for audit trail
 *           example: INV-2024-001
 *         lines:
 *           type: array
 *           minItems: 2
 *           items:
 *             $ref: '#/components/schemas/CreateJournalEntryLineRequest'
 *     
 *     CreateJournalEntryLineRequest:
 *       type: object
 *       required:
 *         - accountId
 *       properties:
 *         accountId:
 *           type: string
 *           format: uuid
 *           description: Account ID for this line
 *           example: 123e4567-e89b-12d3-a456-426614174000
 *         debit:
 *           type: number
 *           format: decimal
 *           minimum: 0
 *           description: Debit amount (required if credit is 0)
 *           example: 1500.00
 *         credit:
 *           type: number
 *           format: decimal
 *           minimum: 0
 *           description: Credit amount (required if debit is 0)
 *           example: 0.00
 *         description:
 *           type: string
 *           maxLength: 200
 *           description: Line-specific description
 *           example: Cash received from client
 *     
 *     PostJournalEntryRequest:
 *       type: object
 *       properties:
 *         postDate:
 *           type: string
 *           format: date
 *           description: Date to post the entry (defaults to today)
 *           example: "2024-01-15"
 *     
 *     ReverseJournalEntryRequest:
 *       type: object
 *       required:
 *         - reason
 *       properties:
 *         reason:
 *           type: string
 *           minLength: 1
 *           maxLength: 500
 *           description: Reason for reversing the entry
 *           example: Correction needed - wrong amount
 *         reversalDate:
 *           type: string
 *           format: date
 *           description: Date of the reversal (defaults to today)
 *           example: "2024-01-16"
 *     
 *     TrialBalance:
 *       type: object
 *       properties:
 *         accounts:
 *           type: array
 *           items:
 *             type: object
 *             properties:
 *               accountId:
 *                 type: string
 *                 format: uuid
 *               accountName:
 *                 type: string
 *               accountType:
 *                 type: string
 *               debitBalance:
 *                 type: number
 *                 format: decimal
 *               creditBalance:
 *                 type: number
 *                 format: decimal
 *         totalDebits:
 *           type: number
 *           format: decimal
 *           description: Total of all debit balances
 *           example: 15000.00
 *         totalCredits:
 *           type: number
 *           format: decimal
 *           description: Total of all credit balances
 *           example: 15000.00
 *         isBalanced:
 *           type: boolean
 *           description: Whether debits equal credits
 *           example: true
 *         asOfDate:
 *           type: string
 *           format: date
 *           description: Date the trial balance was generated
 *           example: "2024-01-15"
 */