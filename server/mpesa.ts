import express from 'express';
import crypto from 'crypto';

const router = express.Router();

// --- CONFIGURATION ---
const MPESA_ENV = process.env.MPESA_ENVIRONMENT || 'sandbox';
const BASE_URL = MPESA_ENV === 'production' 
  ? 'https://api.safaricom.co.ke' 
  : 'https://sandbox.safaricom.co.ke';

const CONSUMER_KEY = process.env.MPESA_CONSUMER_KEY || '';
const CONSUMER_SECRET = process.env.MPESA_CONSUMER_SECRET || '';
const PASSKEY = process.env.MPESA_PASSKEY || '';
const SHORTCODE = process.env.MPESA_SHORTCODE || '';
const B2C_SHORTCODE = process.env.MPESA_B2C_SHORTCODE || '';
const INITIATOR_NAME = process.env.MPESA_INITIATOR_NAME || '';
const INITIATOR_PASSWORD = process.env.MPESA_INITIATOR_PASSWORD || '';
const CALLBACK_BASE_URL = process.env.MPESA_CALLBACK_URL || 'https://your-app-url.run.app/api/mpesa/webhooks';

// --- 1. AUTHENTICATION & CACHING ---
let cachedToken: string | null = null;
let tokenExpiryTime: number = 0;

async function getAccessToken(): Promise<string> {
  // Return cached token if still valid (with a 1-minute buffer)
  if (cachedToken && Date.now() < tokenExpiryTime - 60000) {
    return cachedToken;
  }

  const auth = Buffer.from(`${CONSUMER_KEY}:${CONSUMER_SECRET}`).toString('base64');
  const response = await fetch(`${BASE_URL}/oauth/v1/generate?grant_type=client_credentials`, {
    headers: {
      Authorization: `Basic ${auth}`,
    },
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Failed to get access token: ${response.statusText} - ${errorText}`);
  }

  const data = await response.json();
  cachedToken = data.access_token;
  // expires_in is usually 3599 seconds
  tokenExpiryTime = Date.now() + (data.expires_in * 1000);
  return cachedToken!;
}

// Helper to generate password for STK Push
function generatePassword() {
  const timestamp = new Date().toISOString().replace(/[^0-9]/g, '').slice(0, 14);
  const password = Buffer.from(`${SHORTCODE}${PASSKEY}${timestamp}`).toString('base64');
  return { password, timestamp };
}

// --- 2. ACCOUNT ONBOARDING (C2B URL REGISTRATION) ---
router.post('/register-urls', async (req, res) => {
  try {
    const token = await getAccessToken();
    const response = await fetch(`${BASE_URL}/mpesa/c2b/v1/registerurl`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        ShortCode: SHORTCODE,
        ResponseType: 'Completed',
        ConfirmationURL: `${CALLBACK_BASE_URL}/c2b-confirmation`,
        ValidationURL: `${CALLBACK_BASE_URL}/c2b-validation`,
      }),
    });

    const data = await response.json();
    res.json(data);
  } catch (error) {
    console.error('Error registering URLs:', error);
    res.status(500).json({ error: error instanceof Error ? error.message : 'Unknown error' });
  }
});

// --- 3. MONEY IN (STK PUSH) ---
router.post('/stkpush', async (req, res) => {
  const { phone, amount, reference, description } = req.body;

  if (!phone || !amount) {
    return res.status(400).json({ error: 'Phone and amount are required' });
  }

  try {
    const token = await getAccessToken();
    const { password, timestamp } = generatePassword();
    
    // Format phone number to 254...
    let formattedPhone = phone.replace(/\D/g, '');
    if (formattedPhone.startsWith('0')) formattedPhone = `254${formattedPhone.slice(1)}`;
    if (formattedPhone.startsWith('+')) formattedPhone = formattedPhone.slice(1);

    const payload = {
      BusinessShortCode: SHORTCODE,
      Password: password,
      Timestamp: timestamp,
      TransactionType: 'CustomerPayBillOnline',
      Amount: Math.ceil(Number(amount)),
      PartyA: formattedPhone,
      PartyB: SHORTCODE,
      PhoneNumber: formattedPhone,
      CallBackURL: `${CALLBACK_BASE_URL}/stk`,
      AccountReference: reference || 'Furniture Order',
      TransactionDesc: description || 'Payment for furniture',
    };

    const response = await fetch(`${BASE_URL}/mpesa/stkpush/v1/processrequest`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    const data = await response.json();
    
    // TODO: Save initial transaction state to Firestore here using firebase-admin
    // Example: db.collection('transactions').doc(data.CheckoutRequestID).set({ ... })

    res.json(data);
  } catch (error) {
    console.error('STK Push Error:', error);
    res.status(500).json({ error: error instanceof Error ? error.message : 'Unknown error' });
  }
});

// --- 4. MONEY OUT (B2C - Paying Laborers/Refunds) ---
router.post('/b2c', async (req, res) => {
  const { phone, amount, reason, type = 'SalaryPayment' } = req.body;
  // type can be 'SalaryPayment', 'BusinessPayment', 'PromotionPayment'

  try {
    const token = await getAccessToken();
    
    let formattedPhone = phone.replace(/\D/g, '');
    if (formattedPhone.startsWith('0')) formattedPhone = `254${formattedPhone.slice(1)}`;

    // Note: In production, SecurityCredential needs to be RSA encrypted using Safaricom's public cert.
    // For this example, we pass the raw password (works in some sandbox configs, but requires encryption in prod).
    const securityCredential = INITIATOR_PASSWORD; 

    const payload = {
      InitiatorName: INITIATOR_NAME,
      SecurityCredential: securityCredential,
      CommandID: type,
      Amount: Math.ceil(Number(amount)),
      PartyA: B2C_SHORTCODE,
      PartyB: formattedPhone,
      Remarks: reason || 'Payment',
      QueueTimeOutURL: `${CALLBACK_BASE_URL}/b2c-timeout`,
      ResultURL: `${CALLBACK_BASE_URL}/b2c-result`,
      Occasion: reason || 'Payment',
    };

    const response = await fetch(`${BASE_URL}/mpesa/b2c/v1/paymentrequest`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    const data = await response.json();
    res.json(data);
  } catch (error) {
    console.error('B2C Error:', error);
    res.status(500).json({ error: error instanceof Error ? error.message : 'Unknown error' });
  }
});

// --- 4b. MONEY OUT (B2B - Paying Suppliers) ---
router.post('/b2b', async (req, res) => {
  const { receiverShortcode, amount, reference, accountReference } = req.body;

  try {
    const token = await getAccessToken();
    const securityCredential = INITIATOR_PASSWORD; // Needs RSA encryption in prod

    const payload = {
      Initiator: INITIATOR_NAME,
      SecurityCredential: securityCredential,
      CommandID: 'BusinessPayBill', // or BusinessBuyGoods
      SenderIdentifierType: '4', // 4 for Organization
      RecieverIdentifierType: '4', // 4 for Organization
      Amount: Math.ceil(Number(amount)),
      PartyA: SHORTCODE,
      PartyB: receiverShortcode,
      AccountReference: accountReference || 'Supplier Payment',
      Remarks: reference || 'Material Purchase',
      QueueTimeOutURL: `${CALLBACK_BASE_URL}/b2b-timeout`,
      ResultURL: `${CALLBACK_BASE_URL}/b2b-result`,
    };

    const response = await fetch(`${BASE_URL}/mpesa/b2b/v1/paymentrequest`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    const data = await response.json();
    res.json(data);
  } catch (error) {
    console.error('B2B Error:', error);
    res.status(500).json({ error: error instanceof Error ? error.message : 'Unknown error' });
  }
});

// --- 5. RECONCILIATION (Account Balance) ---
router.get('/balance', async (req, res) => {
  try {
    const token = await getAccessToken();
    const securityCredential = INITIATOR_PASSWORD; // Needs RSA encryption in prod

    const payload = {
      Initiator: INITIATOR_NAME,
      SecurityCredential: securityCredential,
      CommandID: 'AccountBalance',
      PartyA: SHORTCODE,
      IdentifierType: '4',
      Remarks: 'Balance Query',
      QueueTimeOutURL: `${CALLBACK_BASE_URL}/balance-timeout`,
      ResultURL: `${CALLBACK_BASE_URL}/balance-result`,
    };

    const response = await fetch(`${BASE_URL}/mpesa/accountbalance/v1/query`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    const data = await response.json();
    res.json(data);
  } catch (error) {
    console.error('Balance Query Error:', error);
    res.status(500).json({ error: error instanceof Error ? error.message : 'Unknown error' });
  }
});

// --- 5b. RECONCILIATION (Transaction Status) ---
router.get('/status/:transactionId', async (req, res) => {
  const { transactionId } = req.params;

  try {
    const token = await getAccessToken();
    const securityCredential = INITIATOR_PASSWORD; // Needs RSA encryption in prod

    const payload = {
      Initiator: INITIATOR_NAME,
      SecurityCredential: securityCredential,
      CommandID: 'TransactionStatusQuery',
      TransactionID: transactionId,
      PartyA: SHORTCODE,
      IdentifierType: '4',
      ResultURL: `${CALLBACK_BASE_URL}/status-result`,
      QueueTimeOutURL: `${CALLBACK_BASE_URL}/status-timeout`,
      Remarks: 'Status Query',
      Occasion: 'Status Query',
    };

    const response = await fetch(`${BASE_URL}/mpesa/transactionstatus/v1/query`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    const data = await response.json();
    res.json(data);
  } catch (error) {
    console.error('Transaction Status Error:', error);
    res.status(500).json({ error: error instanceof Error ? error.message : 'Unknown error' });
  }
});

// ==========================================
// WEBHOOKS (Callbacks from Safaricom)
// ==========================================

// STK Push Callback
router.post('/webhooks/stk', async (req, res) => {
  console.log('STK Callback Received:', JSON.stringify(req.body, null, 2));
  
  const callbackData = req.body?.Body?.stkCallback;
  if (!callbackData) return res.status(400).send('Invalid payload');

  const { ResultCode, ResultDesc, CheckoutRequestID, CallbackMetadata } = callbackData;

  if (ResultCode === 0 && CallbackMetadata) {
    // Transaction successful
    const items = CallbackMetadata.Item;
    const amount = items.find((i: any) => i.Name === 'Amount')?.Value;
    const mpesaReceiptNumber = items.find((i: any) => i.Name === 'MpesaReceiptNumber')?.Value;
    const phoneNumber = items.find((i: any) => i.Name === 'PhoneNumber')?.Value;

    console.log(`STK Success: ${mpesaReceiptNumber} for Ksh ${amount} from ${phoneNumber}`);
    
    // TODO: Update Firestore Database
    // 1. Find transaction by CheckoutRequestID
    // 2. Update status to 'Completed', set reference to mpesaReceiptNumber
    // 3. Update related invoice/project status to 'Paid'
  } else {
    // Transaction failed or cancelled
    console.log(`STK Failed: ${ResultDesc}`);
    // TODO: Update Firestore transaction status to 'Failed'
  }

  res.json({ ResultCode: 0, ResultDesc: 'Accepted' });
});

// C2B Validation
router.post('/webhooks/c2b-validation', (req, res) => {
  console.log('C2B Validation:', req.body);
  // Safaricom expects a response to accept or reject the transaction
  // Return ResultCode 0 to accept, or C2B00011 to reject (e.g., invalid account number)
  res.json({ ResultCode: 0, ResultDesc: 'Accepted' });
});

// C2B Confirmation
router.post('/webhooks/c2b-confirmation', async (req, res) => {
  console.log('C2B Confirmation:', req.body);
  
  const { TransID, TransAmount, BillRefNumber, MSISDN, FirstName } = req.body;
  
  // TODO: Update Firestore Database
  // 1. Create a new Transaction record
  // 2. Match BillRefNumber to an existing Quote/Invoice
  // 3. Mark the invoice as paid

  res.json({ ResultCode: 0, ResultDesc: 'Accepted' });
});

// B2C Result
router.post('/webhooks/b2c-result', async (req, res) => {
  console.log('B2C Result:', JSON.stringify(req.body, null, 2));
  // TODO: Update Firestore with B2C payment status (e.g. mark laborer as paid)
  res.json({ ResultCode: 0, ResultDesc: 'Accepted' });
});

// B2B Result
router.post('/webhooks/b2b-result', async (req, res) => {
  console.log('B2B Result:', JSON.stringify(req.body, null, 2));
  // TODO: Update Firestore with B2B payment status (e.g. mark material expense as paid)
  res.json({ ResultCode: 0, ResultDesc: 'Accepted' });
});

// Balance Result
router.post('/webhooks/balance-result', async (req, res) => {
  console.log('Balance Result:', JSON.stringify(req.body, null, 2));
  // TODO: Log account balance to Firestore for daily reconciliation
  res.json({ ResultCode: 0, ResultDesc: 'Accepted' });
});

// Status Result
router.post('/webhooks/status-result', async (req, res) => {
  console.log('Transaction Status Result:', JSON.stringify(req.body, null, 2));
  // TODO: Update specific transaction status in Firestore
  res.json({ ResultCode: 0, ResultDesc: 'Accepted' });
});

export default router;
