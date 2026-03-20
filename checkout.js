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

/* ================= ADVANCE PAYMENT - FRONTEND ONLY ================= */

async function startSecureAdvancePayment() {
  const user = auth.currentUser;

  if (!user) {
    alert("⚠️ Please login first!");
    return;
  }

  try {
    payBtn.disabled = true;
    payBtn.innerText = "Processing...";

    const finalAmount = Number(checkoutData.totalAmount) || originalAmount;
    const advanceAmount = Math.round(finalAmount * 0.2 * 100); // paise

    const options = {
      key: "rzp_test_STifaXUhKu9uBB", // yaha apna Razorpay Key ID daal
      amount: advanceAmount,
      currency: "INR",
      name: "Imperial Shots",
      description: "20% Advance Booking Payment",
      prefill: {
        name: checkoutData.name || "",
        email: checkoutData.email || "",
        contact: checkoutData.phone || ""
      },
      notes: {
        packageName: checkoutData.packageName || "",
        originalAmount: String(originalAmount || 0),
        finalAmount: String(finalAmount || 0),
        advanceAmount: String((finalAmount * 0.2).toFixed(2)),
        userId: user.uid
      },
      theme: {
        color: "#000000"
      },
      modal: {
        ondismiss: function () {
          payBtn.disabled = false;
          payBtn.innerText = "Pay Advance";
        }
      },
      handler: async function (response) {
        try {
          const bookingId = "BK" + Date.now();

          const bookingData = {
            bookingId: bookingId,
            userId: user.uid,

            packageName: checkoutData.packageName || "",
            name: checkoutData.name || "",
            email: checkoutData.email || "",
            phone: checkoutData.phone || "",

            eventDate: checkoutData.eventDate || "",
            eventTime: checkoutData.eventTime || "",
            eventLocation: checkoutData.eventLocation || "",
            address: checkoutData.address || "",

            totalAmount: Number(finalAmount.toFixed(2)),
            originalAmount: Number(originalAmount.toFixed(2)),
            advanceAmount: Number((finalAmount * 0.2).toFixed(2)),
            discount: Number(savedAmount.toFixed(2)) || 0,
            couponCode: checkoutData.couponCode || "",

            paymentStatus: "paid",
            paymentMode: "razorpay_frontend_only",
            bookingStatus: "confirmed",

            razorpay_payment_id: response.razorpay_payment_id || "",
            razorpay_order_id: response.razorpay_order_id || "",
            razorpay_signature: response.razorpay_signature || "",

            createdAt: Date.now()
          };

          // user bookings
          await set(ref(db, `bookings/${user.uid}/${bookingId}`), bookingData);

          // admin side all bookings
          await set(ref(db, `allBookings/${bookingId}`), bookingData);

          sessionStorage.removeItem("checkoutData");
          alert("✅ Advance payment successful!");
          window.location.href = "mybookings.html";

        } catch (err) {
          console.error("Booking save error:", err);
          alert("Payment done but booking save failed ❌");
          payBtn.disabled = false;
          payBtn.innerText = "Pay Advance";
        }
      }
    };

    const rzp = new Razorpay(options);
    rzp.open();

  } catch (err) {
    console.error("Payment Failed:", err);
    alert("Payment Failed ❌");
    payBtn.disabled = false;
    payBtn.innerText = "Pay Advance";
  }
}

payBtn.addEventListener("click", startSecureAdvancePayment);