
from flask import Flask, request, jsonify, session, redirect, render_template
import sqlite3
import os
import secrets
from functools import wraps
from datetime import datetime, time
from zoneinfo import ZoneInfo

app = Flask(__name__)

app.secret_key = os.environ.get(
    "SECRET_KEY",
    secrets.token_hex(32)
)

DATABASE = "store.db"

# India Standard Time
IST = ZoneInfo("Asia/Kolkata")

OWNER_USERNAME = os.environ.get("OWNER_USERNAME", "owner")
OWNER_PASSWORD = os.environ.get(
    "OWNER_PASSWORD",
    "ChangeThisPassword123!"
)


def get_db():
    conn = sqlite3.connect(DATABASE)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    conn = get_db()

    conn.execute("""
        CREATE TABLE IF NOT EXISTS orders (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            order_id TEXT UNIQUE NOT NULL,
            product TEXT NOT NULL,
            variety TEXT NOT NULL,
            quantity INTEGER NOT NULL,
            unit_price INTEGER NOT NULL,
            total_amount INTEGER NOT NULL,
            payment_status TEXT DEFAULT 'PENDING',
            order_status TEXT DEFAULT 'PAYMENT_PENDING',
            delivery_location TEXT DEFAULT '',
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    """)

    conn.commit()
    conn.close()


def owner_required(func):
    @wraps(func)
    def wrapper(*args, **kwargs):
        if not session.get("owner_logged_in"):
            return redirect("/owner")
        return func(*args, **kwargs)
    return wrapper


# Get current India time
def get_india_time():
    return datetime.now(IST)


# Check shop opening time
def is_shop_open():
    current_time = get_india_time().time()

    opening_time = time(20, 0)
    closing_time = time(2, 0)

    return (
        current_time >= opening_time
        or current_time < closing_time
    )


# Get current product price
def get_current_price():
    now = get_india_time()
    hour = now.hour

    if not is_shop_open():
        return None

    elapsed_hours = (
        hour - 20 if hour >= 20 else hour + 4
    )

    return 30 + elapsed_hours * 10


@app.route("/")
def home():
    shop_open = is_shop_open()

    return render_template(
        "index.html",
        shop_open=shop_open
    )


@app.route("/owner")
def owner_login_page():
    return render_template("owner_login.html")


@app.route("/owner/login", methods=["POST"])
def owner_login():
    username = request.form.get("username", "")
    password = request.form.get("password", "")

    if username == OWNER_USERNAME and password == OWNER_PASSWORD:
        session.clear()
        session["owner_logged_in"] = True
        return redirect("/owner/dashboard")

    return "Invalid username or password", 401


@app.route("/owner/dashboard")
@owner_required
def dashboard():
    return render_template("owner_dashboard.html")


@app.route("/owner/logout", methods=["POST"])
def owner_logout():
    session.clear()
    return redirect("/owner")


# ONE ORDER ID FOR ALL VARIETIES
@app.route("/api/orders", methods=["POST"])
def create_order():
    data = request.get_json(silent=True) or {}

    items = data.get("items")

    if not isinstance(items, list) or not items or len(items) > 3:
        return jsonify({"error": "Invalid cart items"}), 400

    price = get_current_price()

    if price is None:
        return jsonify({"error": "Shop is closed"}), 403

    allowed_varieties = ["Total", "Gold", "Chance"]
    seen = set()
    total_quantity = 0
    total_amount = 0
    item_details = []

    for item in items:
        if not isinstance(item, dict):
            return jsonify({"error": "Invalid item"}), 400

        variety = item.get("variety")
        quantity = item.get("quantity")

        if variety not in allowed_varieties or variety in seen:
            return jsonify({"error": "Invalid or duplicate variety"}), 400

        if type(quantity) is not int or not 1 <= quantity <= 100:
            return jsonify({"error": "Invalid quantity"}), 400

        seen.add(variety)
        subtotal = price * quantity
        total_quantity += quantity
        total_amount += subtotal

        item_details.append(f"{variety}: {quantity}")

    if total_quantity > 100:
        return jsonify({"error": "Maximum total quantity is 100"}), 400

    order_id = "ORD-" + secrets.token_hex(4).upper()

    conn = get_db()

    conn.execute("""
        INSERT INTO orders (
            order_id, product, variety, quantity,
            unit_price, total_amount
        )
        VALUES (?, ?, ?, ?, ?, ?)
    """, (
        order_id,
        "Product 1",
        ", ".join(item_details),
        total_quantity,
        price,
        total_amount
    ))

    conn.commit()
    conn.close()

    return jsonify({
        "message": "Order created. Payment pending.",
        "order_id": order_id,
        "amount": total_amount,
        "quantity": total_quantity,
        "unit_price": price,
        "payment_status": "PENDING"
    }), 201


@app.route("/api/orders/<order_id>")
def track_order(order_id):
    conn = get_db()

    order = conn.execute("""
        SELECT order_id, product, variety, quantity,
        total_amount, payment_status, order_status,
        delivery_location
        FROM orders WHERE order_id = ?
    """, (order_id,)).fetchone()

    conn.close()

    if not order:
        return jsonify({"error": "Order not found"}), 404

    return jsonify(dict(order))


@app.route("/api/owner/orders")
@owner_required
def owner_orders():
    conn = get_db()

    orders = conn.execute(
        "SELECT * FROM orders ORDER BY id DESC"
    ).fetchall()

    conn.close()

    return jsonify([dict(order) for order in orders])


@app.route("/api/owner/orders/<order_id>/verify", methods=["POST"])
@owner_required
def verify_payment(order_id):
    conn = get_db()

    result = conn.execute("""
        UPDATE orders
        SET payment_status = 'VERIFIED',
            order_status = 'CONFIRMED'
        WHERE order_id = ? AND payment_status = 'PENDING'
    """, (order_id,))

    conn.commit()
    conn.close()

    if result.rowcount == 0:
        return jsonify({
            "error": "Order not found or already verified"
        }), 404

    return jsonify({
        "message": "Payment verified and order confirmed"
    })


@app.route("/api/owner/orders/<order_id>/update", methods=["POST"])
@owner_required
def update_order(order_id):
    data = request.get_json(silent=True) or {}

    location = data.get("delivery_location", "").strip()
    status = data.get("order_status", "").strip()

    if not isinstance(location, str) or len(location) > 300:
        return jsonify({"error": "Invalid delivery location"}), 400

    allowed_statuses = [
        "CONFIRMED",
        "PREPARING",
        "OUT_FOR_DELIVERY",
        "DELIVERED"
    ]

    if status not in allowed_statuses:
        return jsonify({"error": "Invalid order status"}), 400

    conn = get_db()

    result = conn.execute("""
        UPDATE orders
        SET delivery_location = ?,
            order_status = ?
        WHERE order_id = ? AND payment_status = 'VERIFIED'
    """, (location, status, order_id))

    conn.commit()
    conn.close()

    if result.rowcount == 0:
        return jsonify({
            "error": "Verified order not found"
        }), 404

    return jsonify({
        "message": "Order updated successfully"
    })


init_db()


if __name__ == "__main__":
    app.run(debug=True)
