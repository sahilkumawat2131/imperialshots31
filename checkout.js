import { initializeApp } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js";
import { getDatabase, ref, get, set } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-database.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";

/* ================= FIREBASE CONFIG ================= */

const firebaseConfig = {
  apiKey: "AIzaSyAvfmCKZQGxWdNUyqySV5IPk8DiFU4F23U",
  authDomain: "imperialshots-d468c.firebaseapp.com",
  databaseURL: "https://imperialshots-d468c-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "imperialshots-d468c",
  storageBucket: "imperialshots-d468c.firebasestorage.app",
  messagingSenderId: "819570202874",
  appId: "1:819570202874:web:06f2af78fca0a35f2d5143",
  measurementId: "G-6DQDKML9S5"
};

const app = initializeApp(firebaseConfig);
const db = getDatabase(app);
const auth = getAuth(app);

/* ================= GET CHECKOUT DATA ================= */

let checkoutData = JSON.parse(sessionStorage.getItem("checkoutData"));

if (!checkoutData) {
  alert("⚠️ No package selected!");
  window.location.href = "packages.html";
}

let originalAmount = Number(checkoutData?.totalAmount) || 0;
let savedAmount = 0;

/* ================= DISPLAY ================= */

function displayCheckout() {

  if (!checkoutData) return;

  coPackage.innerText = checkoutData.packageName || "-";

  const finalAmount = Number(checkoutData.totalAmount) || originalAmount;

  coTotal.innerText = finalAmount.toFixed(2);
  coAdvance.innerText = (finalAmount * 0.2).toFixed(2);

  if (savedAmount > 0) {
    couponMessage.innerText =
      "✅ Coupon Applied! You saved ₹" + savedAmount.toFixed(2);
  } else {
    couponMessage.innerText = "";
  }
}

displayCheckout();

/* ================= COUPON ================= */

applyCouponBtn.addEventListener("click", async () => {

  const code = couponInput.value.trim().toUpperCase();
  if (!code) return alert("Enter coupon code");

  try {

    const snap = await get(ref(db, `coupons/${code}`));

    if (!snap.exists()) {
      couponMessage.innerText = "❌ Invalid Coupon";
      return;
    }

    const coupon = snap.val();
    const now = Date.now();

    if (!coupon.active || now < coupon.start || now > coupon.end) {
      couponMessage.innerText = "❌ Coupon Expired";
      return;
    }

    let total = originalAmount;
    savedAmount = 0;

    if (coupon.type === "flat") {
      savedAmount = Number(coupon.value) || 0;
    }

    if (coupon.type === "percent") {
      savedAmount = total * (Number(coupon.value) / 100);
    }

    total -= savedAmount;
    if (total < 0) total = 0;

    checkoutData.totalAmount = parseFloat(total.toFixed(2));
    checkoutData.discount = savedAmount;

    sessionStorage.setItem("checkoutData", JSON.stringify(checkoutData));

    displayCheckout();

  } catch (err) {
    console.error(err);
    alert("Coupon error");
  }
});

/* ================= TERMS CHECKBOX ================= */

function injectCheckbox() {

  if (document.getElementById("payAgreeWrapper")) return;

  const wrapper = document.createElement("div");
  wrapper.id = "payAgreeWrapper";
  wrapper.style = "margin-bottom:12px;";

  wrapper.innerHTML = `
    <label>
      <input type="checkbox" id="payAgree">
      I agree to 
      <a href="terms.html" target="_blank" style="color:blue;">
        Advance, Cancellation & Refund Policy
      </a>
    </label>
  `;

  payBtn.parentNode.insertBefore(wrapper, payBtn);
  payBtn.disabled = true;

  document.getElementById("payAgree").addEventListener("change", (e) => {
    payBtn.disabled = !e.target.checked;
  });
}

injectCheckbox();

/* ================= ADVANCE PAYMENT ================= */

async function startSecureAdvancePayment() {

  const user = auth.currentUser;
  if (!user) {
    alert("⚠️ Please login first!");
    return;
  }

  try {

    const totalAmount = Number(checkoutData.totalAmount || 0);
    const discount = Number(checkoutData.discount || 0);
    const netTotal = totalAmount - discount;
    const advanceAmount = Math.round(netTotal * 0.2);

    const options = {
      key: "rzp_test_ST99xB3PWsb73s", // yaha apna Razorpay Key daalo
      amount: advanceAmount * 100, // paise me
      currency: "INR",
      name: "Imperial Shots",
      description: "Advance Booking Payment",
      handler: async function (paymentResponse) {
        try {
          const finalBookingId = "IMP" + Date.now();

          // Firebase me booking save
          await set(ref(db, `bookings/${finalBookingId}`), {
            bookingID: finalBookingId,
            userId: user.uid,
            ...checkoutData,
            totalAmount,
            advanceAmount,
            paidTotal: advanceAmount,
            remainingAmount: totalAmount - advanceAmount,
            paidAdvance: true,
            paidMid: false,
            paidFinal: false,
            status: "advance_paid",
            createdAt: Date.now(),
            viewedByAdmin: false
          });

          // Payment history save
          await set(ref(db, `bookings/${finalBookingId}/payments/${Date.now()}`), {
            type: "advance",
            amount: advanceAmount,
            paymentId: paymentResponse.razorpay_payment_id,
            paidAt: Date.now()
          });

          // Checkout clear
          sessionStorage.removeItem("checkoutData");

          showPaymentPopup("success");
          window.location.href = "mybookings.html";

        } catch (err) {
          console.error("Payment verification error:", err);
          alert("Payment verification failed ❌");
        }
      },
      theme: { color: "#000000" }
    };

    // Razorpay modal open
    const rzp = new Razorpay(options);
    rzp.open();

  } catch (err) {
    console.error("Payment Failed:", err);
    showPaymentPopup("fail");
  }
}

/* 🔹 Pay Button */
payBtn.addEventListener("click", () => {

  const checkbox = document.getElementById("payAgree");

  if (!checkbox?.checked) {
    alert("⚠️ Please agree to policy");
    return;
  }

  startSecureAdvancePayment();
});