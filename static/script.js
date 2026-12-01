
"use strict";

const UPI_ID = "8002671237@axl";

const products = [
    { name: "Product 1", active: true },
    { name: "Product 2", active: false },
    { name: "Product 3", active: false },
    { name: "Product 4", active: false },
    { name: "Product 5", active: false }
];

const varieties = ["Total", "Gold", "Chance"];

let cart = {};
let trackingInterval = null;

// Get current Indian time
function getIndiaTime() {
    const parts = new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Kolkata",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23"
    }).formatToParts(new Date());

    const hour = Number(parts.find(p => p.type === "hour").value);
    const minute = Number(parts.find(p => p.type === "minute").value);

    return { hour, minute };
}

// Shop timing: 8 PM to 2 AM
function getMarketInfo() {
    const { hour, minute } = getIndiaTime();

    const currentMinutes = hour * 60 + minute;
    const openingMinutes = 20 * 60;
    const closingMinutes = 2 * 60;

    const isOpen =
        currentMinutes >= openingMinutes ||
        currentMinutes < closingMinutes;

    const elapsedHours = isOpen
        ? (hour >= 20 ? hour - 20 : hour + 4)
        : 0;

    return { isOpen, elapsedHours };
}

// Calculate current price
function getCurrentPrice() {
    const market = getMarketInfo();

    if (!market.isOpen) return null;

    return 30 + market.elapsedHours * 10;
}

// Update shop status
function updateShopStatus() {
    const market = getMarketInfo();

    const message = document.getElementById("market-message");
    const qrMessage = document.getElementById("qr-shop-message");

    if (message) {
        message.className = market.isOpen ? "shop-open" : "shop-closed";
        message.textContent = market.isOpen
            ? "MARKET IS OPEN - Closes at 2:00 AM"
            : "SHOP IS CLOSED - Opens at 8:00 PM";
    }

    if (qrMessage) {
        qrMessage.className = market.isOpen ? "shop-open" : "shop-closed";
        qrMessage.textContent = market.isOpen
            ? "SHOP IS OPEN - You can place your order!"
            : "SHOP IS CLOSED - Please visit after 8:00 PM.";
    }
}

// Display products
function displayProducts() {
    const container = document.getElementById("product-container");
    const paymentBox = document.getElementById("payment-box");

    if (!container) return;

    const market = getMarketInfo();

    container.innerHTML = "";

    updateShopStatus();

    if (!market.isOpen) {
        if (paymentBox) paymentBox.style.display = "none";
        cart = {};
    } else {
        if (paymentBox) paymentBox.style.display = "block";
    }

    products.forEach(product => {
        const card = document.createElement("div");
        card.className = "product-card";

        const heading = document.createElement("h2");
        heading.textContent = product.name;
        card.appendChild(heading);

        if (product.active && market.isOpen) {
            const price = document.createElement("h3");
            price.textContent = "Price: ₹" + getCurrentPrice();
            card.appendChild(price);

            const title = document.createElement("p");
            title.textContent = "Select Variety";
            card.appendChild(title);

            varieties.forEach(variety => {
                const button = document.createElement("button");
                button.textContent = variety;

                button.addEventListener("click", () => {
                    addToCart(variety);
                });

                card.appendChild(button);
            });

        } else if (product.active) {
            const status = document.createElement("p");
            status.textContent = "Shop opens at 8 PM";
            card.appendChild(status);

        } else {
            const status = document.createElement("p");
            status.textContent = "Coming Soon";
            card.appendChild(status);
        }

        container.appendChild(card);
    });
}

// Add item to cart
function addToCart(variety) {
    if (!getMarketInfo().isOpen) {
        alert("Shop is closed!");
        displayProducts();
        return;
    }

    if (!cart[variety]) {
        cart[variety] = 0;
    }

    const totalQuantity = Object.values(cart)
        .reduce((sum, quantity) => sum + quantity, 0);

    if (totalQuantity >= 100) {
        alert("Maximum quantity is 100.");
        return;
    }

    cart[variety]++;
    displayCart();
}

// Remove item from cart
function removeFromCart(variety) {
    if (!cart[variety]) return;

    cart[variety]--;

    if (cart[variety] <= 0) {
        delete cart[variety];
    }

    displayCart();
}

// Display cart
function displayCart() {
    const container = document.getElementById("cart-items");
    const quantityElement = document.getElementById("total-quantity");
    const totalElement = document.getElementById("total-price");

    if (!container || !quantityElement || !totalElement) return;

    container.innerHTML = "";

    let totalQuantity = 0;
    let totalAmount = 0;

    const price = getCurrentPrice();

    if (price === null) {
        quantityElement.textContent = "Total Quantity: 0";
        totalElement.textContent = "Total: ₹0";
        container.textContent = "Shop is closed";
        return;
    }

    varieties.forEach(variety => {
        const quantity = cart[variety] || 0;

        if (quantity > 0) {
            totalQuantity += quantity;

            const subtotal = quantity * price;
            totalAmount += subtotal;

            const item = document.createElement("div");
            item.className = "cart-item";

            const details = document.createElement("p");
            details.textContent =
                `${variety} - ${quantity} x ₹${price} = ₹${subtotal}`;

            const removeButton = document.createElement("button");
            removeButton.textContent = "Remove 1";

            removeButton.addEventListener("click", () => {
                removeFromCart(variety);
            });

            item.append(details, removeButton);
            container.appendChild(item);
        }
    });

    if (totalQuantity === 0) {
        container.textContent = "Your cart is empty";
    }

    quantityElement.textContent =
        "Total Quantity: " + totalQuantity;

    totalElement.textContent =
        "Total: ₹" + totalAmount;
}

// Place order
async function placeOrder() {
    if (!getMarketInfo().isOpen) {
        alert("Shop is closed!");
        displayProducts();
        displayCart();
        return;
    }

    const items = varieties
        .filter(variety => (cart[variety] || 0) > 0)
        .map(variety => ({
            variety: variety,
            quantity: cart[variety]
        }));

    if (items.length === 0) {
        alert("Please add a product to your cart.");
        return;
    }

    const button = document.getElementById("checkout-button");
    const message = document.getElementById("order-message");

    if (!button || !message) return;

    button.disabled = true;
    button.textContent = "Creating Order...";
    message.textContent = "";

    try {
        const response = await fetch("/api/orders", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({ items })
        });

        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.error || "Order creation failed");
        }

        const qrContainer = document.getElementById("qrcode");

        if (!qrContainer) {
            throw new Error("QR code container not found.");
        }

        qrContainer.innerHTML = "";

        const upiLink =
            `upi://pay?pa=${encodeURIComponent(UPI_ID)}` +
            `&pn=${encodeURIComponent("Smart Product Store")}` +
            `&am=${result.amount}&cu=INR`;

        new QRCode(qrContainer, {
            text: upiLink,
            width: 200,
            height: 200
        });

        message.textContent =
            `Order ID: ${result.order_id} | ` +
            `Total: ₹${result.amount} | Payment: PENDING. ` +
            `Save your Order ID for tracking.`;

        const trackingInput = document.getElementById("tracking-id");

        if (trackingInput) {
            trackingInput.value = result.order_id;
        }

        cart = {};
        displayCart();

    } catch (error) {
        message.textContent = error.message;

    } finally {
        button.disabled = false;
        button.textContent = "Place Order & Generate Payment QR";
    }
}

// Track order
async function trackOrder() {
    const trackingInput = document.getElementById("tracking-id");
    const resultBox = document.getElementById("tracking-result");

    if (!trackingInput || !resultBox) return;

    const orderId = trackingInput.value.trim();

    if (!orderId) {
        resultBox.textContent = "Please enter your Order ID.";
        return;
    }

    resultBox.textContent = "Checking order...";

    try {
        const response = await fetch(
            `/api/orders/${encodeURIComponent(orderId)}`
        );

        const result = await response.json();

        if (!response.ok) {
            resultBox.textContent =
                result.error || "Order not found.";
            return;
        }

        resultBox.innerHTML = "";
        updateOrderProgress(result.order_status);

        const details = [
            `Order ID: ${result.order_id}`,
            `Product: ${result.product}`,
            `Varieties: ${result.variety}`,
            `Quantity: ${result.quantity}`,
            `Total: ₹${result.total_amount}`,
            `Payment: ${result.payment_status}`,
            `Order Status: ${result.order_status}`,
            `Delivery Location: ${result.delivery_location || "Not updated yet"}`
        ];

        details.forEach(detail => {
            const paragraph = document.createElement("p");
            paragraph.textContent = detail;
            resultBox.appendChild(paragraph);
        });

    } catch (error) {
        resultBox.textContent = "Connection error. Try again.";
    }
}

// Update order progress
function updateOrderProgress(status) {
    const progressBox = document.getElementById("order-progress");

    if (!progressBox) return;

    progressBox.style.display = "block";

    const steps = [
        "step-confirmed",
        "step-preparing",
        "step-delivery",
        "step-delivered"
    ];

    const statusOrder = {
        "CONFIRMED": 0,
        "PREPARING": 1,
        "OUT_FOR_DELIVERY": 2,
        "DELIVERED": 3
    };

    const currentStep = statusOrder[status];

    steps.forEach((stepId, index) => {
        const element = document.getElementById(stepId);

        if (element) {
            element.classList.toggle(
                "active",
                currentStep !== undefined && index <= currentStep
            );
        }
    });
}

// Initial display
displayProducts();
displayCart();

// Refresh shop status every minute
setInterval(() => {
    displayProducts();
    displayCart();
}, 60000);

// Automatic order tracking
function startAutoTracking() {
    if (trackingInterval) {
        clearInterval(trackingInterval);
    }

    const trackingInput = document.getElementById("tracking-id");

    if (!trackingInput) return;

    trackingInterval = setInterval(() => {
        const orderId = trackingInput.value.trim();

        if (orderId) {
            trackOrder();
        }
    }, 10000);
}

startAutoTracking();
