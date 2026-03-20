/* ================= FIREBASE ================= */
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js";
import { getDatabase, ref, onValue, update, push, get } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-database.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";

/* ================= CONFIG ================= */
const firebaseConfig = {
  apiKey: "AIzaSyAvfmCKZQGxWdNUyqySV5IPk8DiFU4F23U",
  authDomain: "imperialshots-d468c.firebaseapp.com",
  databaseURL: "https://imperialshots-d468c-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "imperialshots-d468c"
};

/* ================= INIT ================= */
const app = initializeApp(firebaseConfig);
const db = getDatabase(app);
const auth = getAuth(app);

/* ================= DOM ================= */
const bookingsContainer = document.getElementById("bookingsContainer");
const tabs = document.querySelectorAll(".tab");
const backBtn = document.getElementById("backBtn");

/* ================= STATE ================= */
let currentUserId = null;
let allBookings = {};
let activeStatus = "pending";

/* ================= BACK ================= */
backBtn.addEventListener("click", () => history.back());

/* ================= AUTH ================= */
onAuthStateChanged(auth, user => {
  if (!user) {
    bookingsContainer.innerHTML = "<p>Please login to see bookings</p>";
    return;
  }

  currentUserId = user.uid;

  onValue(ref(db, "bookings"), snap => {
    const data = snap.val() || {};
    allBookings = Object.fromEntries(
      Object.entries(data).filter(([k, b]) => b.userId === currentUserId)
    );
    renderBookings();
  });
});

/* ================= TABS ================= */
tabs.forEach(tab => {
  tab.addEventListener("click", () => {
    tabs.forEach(t => t.classList.remove("active"));
    tab.classList.add("active");
    activeStatus = tab.dataset.status;
    renderBookings();
  });
});

/* ================= RENDER BOOKINGS ================= */
function renderBookings() {
  bookingsContainer.innerHTML = "";

  const filtered = Object.entries(allBookings).filter(([key, b]) => {
    if (activeStatus === "pending") return ["advance_paid", "mid_paid"].includes(b.status);
    if (activeStatus === "completed") return b.status === "completed";
    if (activeStatus === "canceled") return b.status === "canceled";
    return true;
  });

  if (!filtered.length) {
    bookingsContainer.innerHTML = "<p>No bookings found</p>";
    return;
  }

  filtered.forEach(([bookingKey, booking]) => {
    const card = document.createElement("div");
    card.className = "booking-card";

    card.innerHTML = `
      <h3>${booking.packageName}</h3>
      <p><b>Booking ID:</b> ${booking.bookingID}</p>

      <p><b>Status:</b> 
        ${
          booking.status === "mid_paid"
            ? `Mid Paid (₹${booking.midAmount})`
            : booking.status === "completed"
            ? "Completed"
            : booking.status
        }
      </p>

      ${booking.paidFinal ? `
        <p><b>Total:</b> ₹${booking.totalAmount}</p>
        <p><b>Paid:</b> ₹${booking.paidTotal}</p>
        <p><b>Remaining:</b> ₹${booking.remainingAmount}</p>
      ` : ""}

      <div class="payment-section">
        <button disabled>Advance Paid</button>
        <button class="mid-btn" ${booking.paidMid ? "disabled" : ""}>
          ${booking.paidMid ? `Mid Paid (₹${booking.midAmount})` : "Pay Mid"}
        </button>
        <button class="final-btn" ${!booking.paidMid || booking.paidFinal ? "disabled" : ""}>
          ${booking.paidFinal ? `Final Paid (₹${booking.finalAmount})` : "Pay Final"}
        </button>
        ${booking.paidFinal ? `<button class="invoice-btn">Download Invoice</button>` : ""}
      </div>
    `;

    bookingsContainer.appendChild(card);

    card.querySelector(".mid-btn")?.addEventListener("click", () => startSecurePayment(bookingKey, "mid"));
    card.querySelector(".final-btn")?.addEventListener("click", () => startSecurePayment(bookingKey, "final"));
    card.querySelector(".invoice-btn")?.addEventListener("click", () => generateInvoice(booking));
  });
}

/* ================= SECURE PAYMENT ================= */
async function startSecurePayment(bookingId, paymentType) {
  const user = auth.currentUser;
  if (!user) { alert("⚠️ Please login first!"); return; }

  try {
    const bookingRef = ref(db, `bookings/${bookingId}`);
    const snap = await get(bookingRef);
    if (!snap.exists()) { alert("Booking not found ❌"); return; }

    const booking = snap.val();

    const total = Number((booking.totalAmount || 0).toString().replace(/,/g, ""));
    const discount = Number((booking.discount || 0).toString().replace(/,/g, ""));
    const netTotal = total - discount;

    if (isNaN(netTotal) || netTotal <= 0) {
      alert("⚠️ Invalid booking amount");
      return;
    }

    let amountToPay = 0;

    // 🔹 MID = 30%
    if (paymentType === "mid") {
      amountToPay = Math.ceil(netTotal * 0.3);
    }

    // 🔹 FINAL = remaining amount (perfect calculation)
    if (paymentType === "final") {
      const alreadyPaid = Number(booking.paidTotal || 0);
      amountToPay = Math.ceil(netTotal - alreadyPaid);
    }

    if (amountToPay < 1) amountToPay = 1;

    const options = {
      key: "rzp_test_ST99xB3PWsb73s",
      amount: amountToPay * 100,
      currency: "INR",
      name: "Imperial Shots",
      description: paymentType === "mid" ? "Mid Payment" : "Final Payment",

      handler: async function(paymentResponse) {
        try {
          const paymentsRef = ref(db, `bookings/${bookingId}/payments`);

          await push(paymentsRef, {
            type: paymentType,
            amount: amountToPay,
            paymentId: paymentResponse.razorpay_payment_id,
            date: Date.now()
          });

          const updates = {};

          if (paymentType === "mid") {
            updates.paidMid = true;
            updates.midAmount = amountToPay;
            updates.paidTotal = (booking.paidTotal || 0) + amountToPay; // 🔥 important
            updates.remainingAmount = netTotal - updates.paidTotal;
            updates.status = "mid_paid";
          }

          if (paymentType === "final") {
            updates.paidFinal = true;
            updates.finalAmount = amountToPay;
            updates.paidTotal = (booking.paidTotal || 0) + amountToPay;
            updates.remainingAmount = Math.max(0, netTotal - updates.paidTotal);
            updates.status = "completed";
            updates.finalPaidDate = Date.now();
          }

          await update(bookingRef, updates);

          alert("Payment Successful ✅");
          location.reload();

        } catch (err) {
          console.error("Payment save error:", err);
          alert("Payment verification failed ❌");
        }
      },

      theme: { color: "#000000" }
    };

    const rzp = new Razorpay(options);
    rzp.open();

  } catch (err) {
    console.error("Payment error:", err);
    alert("Payment failed ❌");
  }
}
/* ================= INVOICE ================= */
function generateInvoice(booking) {
  try {
    const win = window.open("", "_blank");
    const totalAmount = Number(booking.totalAmount || 0);
    const discount = Number(booking.discount || 0);
    const baseAmount = totalAmount / 1.18;
    const gstAmount = totalAmount - baseAmount;
    const grandTotal = baseAmount + gstAmount - discount;
    const paymentDate = booking.finalPaidDate ? new Date(booking.finalPaidDate).toLocaleDateString() : new Date().toLocaleDateString();
    const invoiceNumber = "IMP" + (booking.bookingID?.slice(-6) || Date.now());
    const paymentStatus = booking.status === "completed" ? "Paid" : booking.status;
    const paymentMethod = "Online";

    const formatCurrency = (num) => "₹" + Number(num).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

    win.document.write(`
      <html>
      <head>
        <title>Invoice - ${booking.bookingID}</title>
        <style>
          body { font-family: Arial, sans-serif; padding: 50px; color: #333; }
          .header { display:flex; justify-content:space-between; align-items:flex-start; }
          .logo { width: 150px; }
          .invoice-right { text-align:right; }
          .invoice-right h1 { font-size:38px; margin:0; }
          .meta { margin-top:10px; font-size:14px; }
          .billing { margin-top:50px; display:flex; justify-content:space-between; }
          table { width:100%; border-collapse: collapse; margin-top:40px; }
          table, th, td { border: 1px solid #ccc; }
          th, td { padding:12px; }
          th { background:#f2f2f2; }
          .summary { margin-top:20px; text-align:right; font-size:18px; font-weight:bold; }
          .payment-info { margin-top:20px; font-size:14px; }
          .footer { margin-top:70px; display:flex; justify-content:space-between; }
          .terms { width:60%; font-size:13px; line-height:1.6; }
          .signature { width:30%; text-align:right; }
          .stamp { width:120px; height:120px; border-radius:50%; object-fit:cover; margin-bottom:10px; }
          .copyright { margin-top:60px; text-align:center; font-size:12px; color:#777; }
        </style>
      </head>
      <body>
        <div class="header">
          <div><img src="original.png" class="logo"></div>
          <div class="invoice-right">
            <h1>INVOICE</h1>
            <div class="meta">
              <div><b>Booking ID:</b> ${booking.bookingID}</div>
              <div><b>Invoice No:</b> ${invoiceNumber}</div>
              <div><b>Date:</b> ${paymentDate}</div>
            </div>
          </div>
        </div>
        <hr>
        <div class="billing">
          <div>
            <h3>Billed To</h3>
            <p><b>${booking.clientName}</b></p>
            <p>${booking.clientPhone || "-"}</p>
          </div>
          <div style="text-align:right;">
            <h3>Billed From</h3>
            <p><b>Imperial Shots</b></p>
            <p>infoimperialshots@gmail.com</p>
          </div>
        </div>
        <table>
          <tr>
            <th>Description</th>
            <th>Type</th>
            <th>Discount</th>
            <th>Amount (Base)</th>
            <th>GST 18%</th>
          </tr>
          <tr>
            <td>${booking.packageName}</td>
            <td>${booking.eventType || "-"}</td>
            <td>${formatCurrency(discount)}</td>
            <td>${formatCurrency(baseAmount)}</td>
            <td>${formatCurrency(gstAmount)}</td>
          </tr>
        </table>
        <div class="summary">
          Grand Total: ${formatCurrency(grandTotal)}
        </div>
        <div class="payment-info">
          <p><b>Status:</b> ${paymentStatus}</p>
          <p><b>Payment Method:</b> ${paymentMethod}</p>
        </div>
        <div class="footer">
          <div class="terms">
            <h4>Terms & Conditions</h4>
            <p>• Advance payment is non-refundable.</p>
            <p>• Once booking is confirmed, it cannot be cancelled.</p>
            <p>• Event date can be changed before 20–25 days prior.</p>
            <p>• Otherwise extra charges will be added.</p>
            <p>• Please read our refund & privacy policy carefully.</p>
          </div>
          <div class="signature">
            <img src="official-stamp-imperialshots.jpeg" class="stamp">
            <p><b>Authorized Signature</b></p>
          </div>
        </div>
        <div class="copyright">
          © 2026 ImperialShots. All Rights Reserved.
        </div>
      </body>
      </html>
    `);

    win.document.close();
    win.print();

  } catch (err) {
    console.error("Invoice error:", err);
    alert("Invoice generation failed ❌");
  }
}