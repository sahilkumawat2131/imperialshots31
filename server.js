const Razorpay = require("razorpay");
const crypto = require("crypto");

/* ================= RAZORPAY ================= */

const razorpay = new Razorpay({
  key_id: process.env.RAZORPAY_KEY_ID,
  key_secret: process.env.RAZORPAY_KEY_SECRET,
});

/* ================= HANDLER ================= */

module.exports = async (req, res) => {
  const { url, method } = req;

  // ✅ Health check
  if (url === "/" && method === "GET") {
    return res.status(200).send("🚀 Backend Running");
  }

  // ✅ CREATE ORDER
  if (url === "/create-order" && method === "POST") {
    try {
      const { amount } = req.body;

      const order = await razorpay.orders.create({
        amount: Math.round(amount * 100),
        currency: "INR",
        receipt: "rcpt_" + Date.now(),
      });

      return res.status(200).json({
        success: true,
        orderId: order.id,
        amount: order.amount,
        key: process.env.RAZORPAY_KEY_ID,
      });
    } catch (err) {
      console.error(err);
      return res.status(500).json({ success: false });
    }
  }

  // ✅ VERIFY PAYMENT
  if (url === "/verify-payment" && method === "POST") {
    try {
      const {
        razorpay_order_id,
        razorpay_payment_id,
        razorpay_signature,
      } = req.body;

      const body = razorpay_order_id + "|" + razorpay_payment_id;

      const expectedSignature = crypto
        .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
        .update(body)
        .digest("hex");

      if (expectedSignature !== razorpay_signature) {
        return res.status(400).json({ success: false });
      }

      return res.status(200).json({ success: true });
    } catch (err) {
      return res.status(500).json({ success: false });
    }
  }

  return res.status(404).send("Not Found");
};