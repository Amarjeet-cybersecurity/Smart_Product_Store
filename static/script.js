
"use strict";

const UPI_ID = "DrDoom@y34";

const products = [
    { name: "Product 1", active: true },
    { name: "Product 2", active: false },
    { name: "Product 3", active: false },
    { name: "Product 4", active: false },
    { name: "Product 5", active: false }
];

const varieties = ["Total", "Gold", "Chance"];

let cart = {};

function getMarketInfo() {
    const hour = new Date().getHours();
    const isOpen = hour >= 22 || hour < 6;

    const elapsedHours = isOpen
        ? (hour >= 22 ? hour - 22 : hour + 2)
        : 0;

    return { isOpen, elapsedHours };
}

function getCurrentPrice() {
    const market = getMarketInfo();

    if (!market.isOpen) return null;

    return 30 + market.elapsedHours * 10;
}

function displayProducts() {
    const container = document.getElementById("product-container");
    const message = document.getElementById("market-message");
    const paymentBox = document.getElementById("payment-box");

    const market = getMarketInfo();

    container.innerHTML = "";

    if (!market.isOpen) {
        message.textContent =
            "SHOP IS CLOSED - PLEASE WAIT! Opens at 10 PM";

        paymentBox.style.display = "none";
        cart = {};

    } else {
        message.textContent = "MARKET IS OPEN - Closes at 6 AM";
        paymentBox.style.display = "block";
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
            status.textContent = "Shop opens at 10 PM";
            card.appendChild(status);

        } else {
            const status = document.createElement("p");
            status.textContent = "Coming Soon";
            card.appendChild(status);
        }

        container.appendChild(card);
    });
}

function addToCart(variety) {
    if (!getMarketInfo().isOpen) {
        alert("Shop is closed!");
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

function removeFromCart(variety) {
    if (!cart[variety]) return;

    cart[variety]--;

    if (cart[variety] <= 0) {
        delete cart[variety];
    }

    displayCart();
}

function displayCart() {
    const container = document.getElementById("cart-items");
    const quantityElement = document.getElementById("total-quantity");
    const totalElement = document.getElementById("total-price");

    container.innerHTML = "";

    let totalQuantity = 0;
    let totalAmount = 0;

    const price = getCurrentPrice();

    if (price === null) return;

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

async function placeOrder() {
    if (!getMarketInfo().isOpen) {
        alert("Shop is closed!");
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

        document.getElementById("qrcode").innerHTML = "";

        const upiLink =
            `upi://pay?pa=${encodeURIComponent(UPI_ID)}` +
            `&pn=${encodeURIComponent("Smart Product Store")}` +
            `&am=${result.amount}&cu=INR`;

        new QRCode(document.getElementById("qrcode"), {
            text: upiLink,
            width: 200,
            height: 200
        });

        message.textContent =
            `Order ID: ${result.order_id} | ` +
            `Total: ₹${result.amount} | Payment: PENDING. ` +
            `Save your Order ID for tracking.`;

        document.getElementById("tracking-id").value =
            result.order_id;

        cart = {};
        displayCart();

    } catch (error) {
        message.textContent = error.message;

    } finally {
        button.disabled = false;
        button.textContent = "Place Order & Generate Payment QR";
    }
}

async function trackOrder() {
    const orderId = document.getElementById("tracking-id")
        .value.trim();

    const resultBox = document.getElementById("tracking-result");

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

displayProducts();
displayCart();

setInterval(() => {
    displayProducts();
    displayCart();
}, 60000);
// Automatic Order Tracking
let trackingInterval = null;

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
