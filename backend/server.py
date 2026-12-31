from fastapi import FastAPI, APIRouter, HTTPException, Depends, status, Body, UploadFile, File
from fastapi.concurrency import run_in_threadpool
from fastapi.staticfiles import StaticFiles
from fastapi import Request
from fastapi import Response
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from slowapi import Limiter
from slowapi.util import get_remote_address
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, Field, EmailStr, ConfigDict
from typing import List, Optional
from dotenv import load_dotenv
from pathlib import Path
from datetime import datetime, timezone, timedelta
from email.message import EmailMessage
from reportlab.lib.pagesizes import letter
from reportlab.lib import colors
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfgen import canvas
from fastapi.responses import FileResponse
from fastapi.responses import Response as FastAPIResponse
from email.mime.text import MIMEText
from bson import ObjectId
import random
import smtplib
import requests
import json
import resend
import aiosmtplib
import os
import logging
import jwt
import bcrypt
import razorpay
import secrets
import hashlib
import uuid
import textwrap
import cloudinary
import cloudinary.uploader


ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")
resend.api_key = os.environ["RESEND_API_KEY"]

# MongoDB connection
mongo_url = os.environ["MONGO_URL"]
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ["DB_NAME"]]

# JWT Configuration
JWT_SECRET = os.environ["JWT_SECRET"]
JWT_ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 60 * 24 * 7  # 7 days

# Razorpay client
razorpay_client = razorpay.Client(
    auth=(os.environ["RAZORPAY_KEY_ID"], os.environ["RAZORPAY_KEY_SECRET"])
)

# Cloudinary Configuration (server-side only; never expose API secret to frontend)
CLOUDINARY_CLOUD_NAME = os.environ.get("CLOUDINARY_CLOUD_NAME", "").strip()
CLOUDINARY_API_KEY = os.environ.get("CLOUDINARY_API_KEY", "").strip()
CLOUDINARY_API_SECRET = os.environ.get("CLOUDINARY_API_SECRET", "").strip()
CLOUDINARY_FOLDER = os.environ.get("CLOUDINARY_FOLDER", "khajurkart/products").strip() or "khajurkart/products"

if CLOUDINARY_CLOUD_NAME and CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET:
    cloudinary.config(
        cloud_name=CLOUDINARY_CLOUD_NAME,
        api_key=CLOUDINARY_API_KEY,
        api_secret=CLOUDINARY_API_SECRET,
        secure=True,
    )

app = FastAPI()


@app.get("/sitemap.xml", include_in_schema=False)
async def public_sitemap():
    """Build the public sitemap from stable pages and published catalogue products."""
    from urllib.parse import quote
    from xml.sax.saxutils import escape

    base = "https://www.khajurkart.com"
    public_paths = [
        "", "/products", "/about", "/contact", "/bulk-orders", "/faq",
        "/delivery-info", "/returns-refunds", "/privacy-policy",
    ]
    urls = [f"{base}{path}" for path in public_paths]
    cursor = db.products.find({}, {"_id": 0, "id": 1, "is_active": 1, "published": 1, "status": 1, "stock": 1, "sizes": 1})
    async for product in cursor:
        product_id = str(product.get("id") or "").strip()
        if not product_id or product.get("is_active") is False or product.get("published") is False:
            continue
        if str(product.get("status", "")).lower() in {"draft", "unpublished", "deleted", "inactive"}:
            continue
        urls.append(f"{base}/product/{quote(product_id, safe='')}")

    unique_urls = list(dict.fromkeys(urls))
    xml = '<?xml version="1.0" encoding="UTF-8"?>\n'
    xml += '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    xml += "".join(f"  <url><loc>{escape(url)}</loc></url>\n" for url in unique_urls)
    xml += "</urlset>"
    return FastAPIResponse(content=xml, media_type="application/xml", headers={"Cache-Control": "public, max-age=300, s-maxage=300"})


(ROOT_DIR / "static" / "uploads" / "products").mkdir(parents=True, exist_ok=True)
app.mount("/static", StaticFiles(directory=str(ROOT_DIR / "static")), name="static")

limiter = Limiter(key_func=get_remote_address)
app.state.limiter = limiter
origins = [
    "http://localhost:3000",
    "https://khajurkart.com",
    "https://www.khajurkart.com",
    "https://khajurkart1.vercel.app",
    "https://khajurkart1.onrender.com",
    "https://khajurkart1-ho0847ugh-khajurkart.vercel.app",
]
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ================= middleware =================


# =========================
# SECURITY HEADERS
# =========================
@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    response = await call_next(request)

    # ----------------------------
    # Clickjacking Protection
    # ----------------------------
    response.headers["X-Frame-Options"] = "DENY"

    # ----------------------------
    # MIME Sniffing Protection
    # ----------------------------
    response.headers["X-Content-Type-Options"] = "nosniff"

    # ----------------------------
    # Legacy XSS Protection
    # ----------------------------
    response.headers["X-XSS-Protection"] = "1; mode=block"

    # ----------------------------
    # Referrer Policy
    # ----------------------------
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"

    # ----------------------------
    # HTTPS Enforcement
    # ----------------------------
    response.headers["Strict-Transport-Security"] = (
        "max-age=31536000; includeSubDomains; preload"
    )

    # ----------------------------
    # Browser Feature Restrictions
    # ----------------------------
    response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"

    # ----------------------------
    # Cross-Origin Protection
    # ----------------------------
    response.headers["Cross-Origin-Opener-Policy"] = "same-origin"
    response.headers["Cross-Origin-Resource-Policy"] = "same-site"

    # ----------------------------
    # Adobe Cross-Domain Policy
    # ----------------------------
    response.headers["X-Permitted-Cross-Domain-Policies"] = "none"

    # ----------------------------
    # Cache Control
    # ----------------------------
    response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, max-age=0"
    response.headers["Pragma"] = "no-cache"
    response.headers["Expires"] = "0"

    # ----------------------------
    # Remove Server Header (if present)
    # ----------------------------
    # if "server" in response.headers:
    #    del response.headers["server"]

    # ----------------------------
    # Content Security Policy
    # ----------------------------
    response.headers["Content-Security-Policy"] = (
        # Default
        "default-src 'self'; "
    
        # JavaScript
        "script-src "
        "'self' "
        "'unsafe-inline' "
       # "'unsafe-eval' "
        "blob: "
        "https://www.googletagmanager.com "
        "https://www.google-analytics.com "
        "https://accounts.google.com "
        "https://checkout.razorpay.com "
        "https://cdn.razorpay.com "
        "https://us-assets.i.posthog.com; "
    
        # Web Workers
        "worker-src "
        "'self' "
        "blob:; "
    
        # CSS
        "style-src "
        "'self' "
        "'unsafe-inline' "
        "https://fonts.googleapis.com; "
    
        # Fonts
        "font-src "
        "'self' "
        "https://fonts.gstatic.com "
        "data:; "
    
        # Images
        "img-src "
        "'self' "
        "data: "
        "blob: "
        "https:; "
    
        # API / Fetch / XHR / WebSocket
        "connect-src "
        "'self' "
        "https://khajurkart1.onrender.com "
        "https://khajurkart.com "
        "https://www.khajurkart.com "
        "https://api.razorpay.com "
        "https://lumberjack.razorpay.com "
        "https://accounts.google.com "
        "https://www.google.com "
        "https://analytics.google.com "
        "https://www.google-analytics.com "
        "https://us.i.posthog.com "
        "https://us-assets.i.posthog.com "
        "wss://us.i.posthog.com; "
    
        # Frames / Iframes
        "frame-src "
        "'self' "
        "https://checkout.razorpay.com "
        "https://api.razorpay.com "
        "https://accounts.google.com; "
    
        # Forms
        "form-action 'self'; "
    
        # Security
        "object-src 'none'; "
        "base-uri 'self'; "
        "frame-ancestors 'none'; "
    
        # Upgrade HTTP → HTTPS
        "upgrade-insecure-requests;"
    )

    return response


# ================= END =================

api_router = APIRouter(prefix="/api")


@app.get("/health")
async def health():
    return {"status": "ok"}


@app.head("/")
async def root_head():
    return {"status": "ok"}


@app.get("/")
async def root():
    return {"message": "KhajurKart Backend Running 🚀"}


security = HTTPBearer()

# ============ MODELS ============


class UserRegister(BaseModel):
    name: str
    email: EmailStr
    password: str
    phone: Optional[str] = None


class UserLogin(BaseModel):
    email: EmailStr
    password: str


class User(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str
    name: str
    email: str
    role: Optional[str] = "user"
    phone: Optional[str] = None
    created_at: str
    addresses: Optional[List[dict]] = []


class Category(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str
    name: str
    slug: str
    description: str
    image: str


# ─── Product Image Helpers & Cloudinary Config ─────────────────────────────────

ALLOWED_IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}
ALLOWED_IMAGE_TYPES = {"image/jpeg", "image/png", "image/webp"}
MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024  # 5 MB


def is_cloudinary_configured() -> bool:
    return bool(CLOUDINARY_CLOUD_NAME and CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET)


def normalize_product_images(
    image: Optional[str] = None,
    images: Optional[List] = None,
    public_id: Optional[str] = None,
):
    cleaned = []
    index_by_url = {}

    for item in (images or []):
        url = ""
        pid = None
        if isinstance(item, dict):
            url = (item.get("url") or "").strip()
            pid = (item.get("public_id") or "").strip() or None
        elif hasattr(item, "url"):
            url = (getattr(item, "url", "") or "").strip()
            pid = (getattr(item, "public_id", None) or "").strip() or None
        elif isinstance(item, str):
            url = item.strip()

        if not url:
            continue

        if url in index_by_url:
            existing_idx = index_by_url[url]
            if pid and not cleaned[existing_idx].get("public_id"):
                cleaned[existing_idx]["public_id"] = pid
        else:
            index_by_url[url] = len(cleaned)
            cleaned.append({"url": url, "public_id": pid})

    primary_candidate = image.strip() if isinstance(image, str) else ""
    primary_pid_candidate = public_id.strip() if isinstance(public_id, str) else None
    if primary_pid_candidate == "":
        primary_pid_candidate = None

    if not cleaned and primary_candidate:
        cleaned.append({"url": primary_candidate, "public_id": primary_pid_candidate})

    primary_url = cleaned[0]["url"] if cleaned else primary_candidate
    primary_pid = cleaned[0].get("public_id") if cleaned else primary_pid_candidate
    return primary_url, primary_pid, cleaned


def hydrate_product_images(product_doc: dict) -> dict:
    if not isinstance(product_doc, dict):
        return product_doc
    primary_url, primary_pid, cleaned = normalize_product_images(
        product_doc.get("image"),
        product_doc.get("images"),
        product_doc.get("public_id"),
    )
    product_doc["image"] = primary_url
    product_doc["public_id"] = primary_pid
    product_doc["images"] = cleaned
    return product_doc


def collect_cloudinary_public_ids(product_doc: Optional[dict]) -> set:
    if not isinstance(product_doc, dict):
        return set()
    ids = set()
    top_pid = product_doc.get("public_id")
    if isinstance(top_pid, str) and top_pid.strip():
        ids.add(top_pid.strip())
    for item in (product_doc.get("images") or []):
        if isinstance(item, dict):
            pid = item.get("public_id")
            if isinstance(pid, str) and pid.strip():
                ids.add(pid.strip())
    return ids


async def delete_cloudinary_images(public_ids) -> None:
    if not public_ids or not is_cloudinary_configured():
        return
    for pid in public_ids:
        if not isinstance(pid, str) or not pid.strip():
            continue
        try:
            await run_in_threadpool(
                cloudinary.uploader.destroy,
                pid.strip(),
                resource_type="image",
                invalidate=True,
            )
        except Exception:
            logging.exception("Failed to delete Cloudinary image %s", pid)


class ProductImage(BaseModel):
    model_config = ConfigDict(extra="ignore")
    url: str
    public_id: Optional[str] = None


class Product(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str
    name: str
    price: Optional[float] = None
    description: str
    category: str
    image: str = ""
    public_id: Optional[str] = None
    images: List[ProductImage] = []
    stock: int
    featured: bool = False
    delivery_charge: float = 0.0
    base_original_price: Optional[float] = None
    original_price: Optional[float] = None
    sizes: List[dict] = []
    variation_type: str = "weight"
    customization_enabled: bool = False


class ProductCreate(BaseModel):
    name: str
    description: str
    original_price: Optional[float] = None
    category: str
    image: Optional[str] = ""
    public_id: Optional[str] = None
    images: List[object] = []
    stock: int
    featured: bool = False
    delivery_charge: float = 0.0
    base_original_price: Optional[float] = None

    sizes: List[dict] = []
    variation_type: str = "weight"
    customization_enabled: bool = False


class ProductUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    original_price: Optional[float] = None
    category: Optional[str] = None
    image: Optional[str] = None
    public_id: Optional[str] = None
    images: Optional[List[object]] = None
    stock: Optional[int] = None
    featured: Optional[bool] = None
    delivery_charge: Optional[float] = None
    base_original_price: Optional[float] = None

    sizes: Optional[List[dict]] = None
    variation_type: Optional[str] = None
    customization_enabled: Optional[bool] = None


class CartItem(BaseModel):
    product_id: str
    quantity: int
    size: Optional[str] = None
    variation_type: Optional[str] = None


class CartItemResponse(BaseModel):
    model_config = ConfigDict(extra="ignore")
    product_id: str
    quantity: int
    product: Optional[Product] = None


class Cart(BaseModel):
    model_config = ConfigDict(extra="ignore")
    user_id: str
    items: List[CartItemResponse]


class OrderItem(BaseModel):
    product_id: str
    product_name: str
    quantity: int
    size: Optional[str] = None
    original_price: Optional[float] = None  # ✅ ADD
    price: float
    discount: Optional[int] = 0  # ✅ ADD

    model_config = ConfigDict(extra="allow")  # 🔥 ADD THIS


class Order(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str
    user_id: str
    customer_name: str
    customer_email: str
    items: List[OrderItem]
    total_amount: float
    delivery_charges: float
    payment_method: str
    payment_status: str
    razorpay_order_id: Optional[str] = None
    razorpay_payment_id: Optional[str] = None
    shipping_address: dict
    status: str
    tracking_id: Optional[str] = None
    created_at: str


class ReturnRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str
    order_id: str
    user_id: str
    customer_name: str
    customer_email: str
    items: List[OrderItem]
    reason: str
    request_type: str  # "return" or "exchange"
    status: str  # "pending", "approved", "rejected", "completed"
    images: Optional[List[str]] = None
    admin_notes: Optional[str] = None
    created_at: str


class CreateReturnRequest(BaseModel):
    order_id: str
    items: List[OrderItem]
    reason: str
    request_type: str
    images: Optional[List[str]] = None


class CreateOrder(BaseModel):
    items: List[OrderItem]
    total_amount: float
    payment_method: str
    shipping_address: dict
    coupon_code: Optional[str] = None  # ✅ ADD
    discount_amount: Optional[float] = 0  # ✅ ADD
    coupon_id: Optional[str] = None  # ✅ ADD


class AdminDeliveryFeeUpdate(BaseModel):
    delivery_charge: float = Field(ge=0)
    customer_confirmed: bool = False


class RazorpayOrder(BaseModel):
    order_id: str
    currency: str = "INR"


class RazorpayVerify(BaseModel):
    razorpay_order_id: str
    razorpay_payment_id: str
    razorpay_signature: str
    order_id: str


class Review(BaseModel):
    id: str
    product_id: str
    user_name: str
    rating: int
    comment: str
    created_at: str


class ContactForm(BaseModel):
    name: str = Field(min_length=2)
    email: EmailStr
    phone: Optional[str]
    message: str = Field(min_length=5)


class VerifyRequest(BaseModel):
    email: str
    verification_code: str


class VerifyRequest(BaseModel):
    email: str
    verification_code: str
    
    
class ProfileUpdate(BaseModel):
    name: str
    phone: str | None = None


# ============ COUPON MODELS ============


class CouponCreate(BaseModel):
    code: str
    discount_percent: Optional[float] = None
    discount_amount: Optional[float] = None
    discount_type: str = "percent"  # "percent" or "fixed"
    min_order: float = 0
    max_uses: int = 100
    expiry: Optional[str] = None  # ISO date string
    description: Optional[str] = None
    is_active: bool = True
    is_welcome: bool = False  # True = welcome coupon for new users


class CouponUpdate(BaseModel):
    discount_percent: Optional[float] = None
    discount_amount: Optional[float] = None
    discount_type: Optional[str] = None
    min_order: Optional[float] = None
    max_uses: Optional[int] = None
    expiry: Optional[str] = None
    description: Optional[str] = None
    is_active: Optional[bool] = None
    is_welcome: Optional[bool] = None


class ApplyCoupon(BaseModel):
    code: str
    order_amount: float


# ============ AUTH HELPERS ============

ADMIN_EMAILS = ["admin@khajurkart.com", "khajurkart@gmail.com"]  # Admin email list


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_password(plain_password: str, hashed_password: str) -> bool:
    return bcrypt.checkpw(
        plain_password.encode("utf-8"), hashed_password.encode("utf-8")
    )


def create_access_token(data: dict) -> str:
    to_encode = data.copy()
    expire = datetime.now(timezone.utc) + timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    to_encode.update({"exp": expire})
    return jwt.encode(to_encode, JWT_SECRET, algorithm=JWT_ALGORITHM)


def generate_reset_token():
    token = secrets.token_urlsafe(32)
    hashed = hashlib.sha256(token.encode()).hexdigest()
    return token, hashed


async def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(security),
) -> dict:
    try:
        token = credentials.credentials
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
        user_id = payload.get("sub")
        if user_id is None:
            raise HTTPException(status_code=401, detail="Invalid token")

        user = await db.users.find_one({"id": user_id}, {"_id": 0, "password": 0})
        if user is None:
            raise HTTPException(status_code=401, detail="User not found")
        return user
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Token expired")
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=401, detail="Invalid token")


async def get_admin_user(current_user: dict = Depends(get_current_user)) -> dict:
    if current_user.get("email") not in ADMIN_EMAILS:
        raise HTTPException(status_code=403, detail="Admin access required")
    return current_user


# ============ EMAIL VERIFICATION ============


def send_verification_email(to_email, name, code):
    try:
        html = f"""
        <!DOCTYPE html>
        <html>
        <body style="margin:0; padding:0; background:#f5f5f5; font-family:Arial, sans-serif;">
          <table width="100%" cellpadding="0" cellspacing="0">
            <tr>
              <td align="center" style="padding:40px 0;">
                <table width="600" cellpadding="0" cellspacing="0" style="background:#ffffff; border-radius:8px; overflow:hidden;">
                  
                  <!-- HEADER -->
                  <tr>
                    <td style="background:#064E3B; padding:30px; text-align:center;">
                      <h1 style="color:#C6A962; margin:0; font-size:28px;">KhajurKart</h1>
                      <p style="color:#ffffff; margin:5px 0 0; font-size:13px;">Premium Dates, Dry Fruits & Spices</p>
                    </td>
                  </tr>

                  <!-- BODY -->
                  <tr>
                    <td style="padding:40px 30px;">
                      <h2 style="color:#064E3B; margin:0 0 20px;">🔐 Verify Your Account</h2>
                      <p style="color:#333; font-size:15px;">Hi <strong>{name}</strong> 👋</p>
                      <p style="color:#555; font-size:14px;">You're just one step away! Use the verification code below to continue:</p>
                      
                      <!-- OTP BOX -->
                      <div style="background:#f0fdf4; border:2px dashed #064E3B; border-radius:8px; padding:20px; text-align:center; margin:25px 0;">
                        <p style="margin:0 0 5px; color:#555; font-size:13px;">Your Verification Code</p>
                        <h1 style="margin:0; color:#064E3B; font-size:42px; letter-spacing:8px;">{code}</h1>
                      </div>

                      <p style="color:#555; font-size:13px;">⏳ This code expires in <strong>10 minutes</strong>.</p>
                      <p style="color:#555; font-size:13px;">🔒 Do not share this code with anyone.</p>

                      <!-- NOT SPAM -->
                      <div style="background:#fff3cd; padding:15px; border-radius:4px; margin:20px 0;">
                        <p style="margin:0; color:#856404; font-size:13px;">
                          📬 If this email is in spam, please mark it as 
                          <strong>"Not Spam"</strong> to receive future emails properly.
                        </p>
                      </div>

                      <!-- ADDRESS FOOTER -->
                      <div style="text-align:center; padding:15px 0; color:#999; font-size:11px;">
                        <p style="margin:0;">KhajurKart | 10-3-313/a, AR Raheem Residency, Hyderabad 500057</p>
                        <p style="margin:5px 0 0;">You received this because you registered at khajurkart.com</p>
                      </div>
                    </td>
                  </tr>

                  <!-- FOOTER -->
                  <tr>
                    <td style="background:#064E3B; padding:20px; text-align:center;">
                      <p style="color:#C6A962; margin:0; font-size:13px;">© 2026 KhajurKart. All rights reserved.</p>
                      <p style="color:#ffffff; margin:5px 0 0; font-size:12px;">Hyderabad, Telangana 500057</p>
                    </td>
                  </tr>

                </table>
              </td>
            </tr>
          </table>
        </body>
        </html>
        """
        resend.Emails.send(
            {
                "from": "KhajurKart <no-reply@khajurkart.com>",
                "to": [to_email],
                "subject": "✨ Your Verification Code - KhajurKart",
                "html": html,
            }
        )
        print("✅ VERIFICATION EMAIL SENT")
    except Exception as e:
        print("❌ VERIFICATION EMAIL ERROR:", str(e))


# ============ AUTH ROUTES ============


@api_router.post("/auth/register")
@limiter.limit("3/minute")
async def register(request: Request, user_data: UserRegister):
    # Check if fully verified user exists
    existing_user = await db.users.find_one(
        {
            "email": user_data.email,
            "is_verified": True,  # ✅ only block if already verified
        }
    )
    if existing_user:
        raise HTTPException(status_code=400, detail="Email already registered")

    # ✅ Delete any previous unverified registration with same email
    await db.users.delete_one({"email": user_data.email, "is_verified": False})

    # Create user
    user_id = f"user_{datetime.now(timezone.utc).timestamp()}"
    hashed_pwd = hash_password(user_data.password)
    verification_code = str(random.randint(100000, 999999))

    user_doc = {
        "id": user_id,
        "name": user_data.name,
        "email": user_data.email,
        "password": hashed_pwd,
        "phone": user_data.phone,
        "role": "user",
        "verification_code": verification_code,
        "is_verified": False,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }

    await db.users.insert_one(user_doc)
    send_verification_email(user_data.email, user_data.name, verification_code)

    # ✅ Don't return token — just success message
    return {"message": "Verification code sent", "email": user_data.email}


@api_router.post("/auth/verify")
async def verify(data: VerifyRequest):
    user = await db.users.find_one({"email": data.email})
    if not user or user.get("verification_code") != data.verification_code:
        raise HTTPException(status_code=400, detail="Invalid verification code")

    await db.users.update_one(
        {"email": data.email},
        {"$set": {"is_verified": True}, "$unset": {"verification_code": ""}},
    )

    # ✅ Return token after verification so frontend can login automatically
    access_token = create_access_token(
        {"sub": user["id"], "role": user.get("role", "user")}
    )

    return {
        "message": "Email verified successfully",
        "access_token": access_token,
        "user": {
            "id": user["id"],
            "name": user["name"],
            "email": user["email"],
            "phone": user.get("phone"),
            "role": user.get("role", "user"),
        },
    }


@api_router.post("/auth/resend-code")
@limiter.limit("2/minute")
async def resend_code(request: Request, email: str):
    user = await db.users.find_one({"email": email})
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    verification_code = str(random.randint(100000, 999999))
    await db.users.update_one(
        {"email": email}, {"$set": {"verification_code": verification_code}}
    )
    send_verification_email(email, user.get("name", "User"), verification_code)
    return {"message": "Verification code resent"}


@api_router.post("/login")
@limiter.limit("5/minute")
async def login(request: Request, data: UserLogin):  # ✅ use model

    user = await db.users.find_one({"email": data.email.lower()})  # ✅ FIX

    if not user:
        raise HTTPException(status_code=401, detail="Invalid email or password")

    if not verify_password(data.password, user["password"]):
        raise HTTPException(status_code=401, detail="Invalid email or password")

    # ✅ Skip verification for admin
    if not user.get("is_verified") and user.get("role") != "admin":
        raise HTTPException(status_code=403, detail="Please verify your email first")

    # ✅ INCLUDE ROLE IN TOKEN (VERY IMPORTANT)
    access_token = create_access_token(
        {"sub": user["id"], "role": user.get("role", "user")}
    )
    return {
        "access_token": access_token,
        "token_type": "bearer",
        "user": {
            "id": user["id"],
            "name": user["name"],
            "email": user["email"],
            "phone": user.get("phone"),
            "role": user.get("role", "user"),  # ✅ send role to frontend
        },
    }


@api_router.get("/auth/me", response_model=User)
async def get_me(current_user: dict = Depends(get_current_user)):
    return User(**current_user)


@api_router.post("/auth/forgot-password")
@limiter.limit("3/minute")
async def forgot_password(request: Request, email: str):
    user = await db.users.find_one({"email": email})

    if not user:
        return {"message": "If the email exists, a reset link has been sent"}

    token, hashed = generate_reset_token()
    await db.users.update_one(
        {"email": email},
        {
            "$set": {
                "reset_token": hashed,
                "reset_expiry": datetime.now(timezone.utc) + timedelta(hours=1),
            }
        },
    )

    reset_url = f"https://khajurkart.com/reset-password?token={token}"

    # ✅ SEND EMAIL
    try:
        resend.Emails.send(
            {
                "from": "KhajurKart <no-reply@khajurkart.com>",
                "to": [email],
                "subject": "🔐 Reset Your Password - KhajurKart",
                "html": f"""
                <div style="font-family: Arial; padding: 20px; max-width: 600px;">
                  <div style="background:#064E3B; padding:20px; text-align:center;">
                    <h1 style="color:#C6A962; margin:0;">KhajurKart</h1>
                  </div>
                  <div style="padding:30px;">
                    <h2 style="color:#064E3B;">Reset Your Password 🔐</h2>
                    <p>Hi {user.get('name', 'there')} 👋</p>
                    <p>We received a request to reset your password.</p>
                    <p>Click the button below to set a new password:</p>
                    <div style="text-align:center; margin:30px 0;">
                      <a href="{reset_url}" 
                         style="background:#064E3B; color:#C6A962; padding:14px 30px; 
                                text-decoration:none; border-radius:4px; 
                                font-weight:bold; font-size:14px;">
                        Reset Password
                      </a>
                    </div>
                    <p style="color:#666; font-size:13px;">⏳ This link expires in <strong>1 hour</strong>.</p>
                    <p style="color:#666; font-size:13px;">🔒 If you didn't request this, ignore this email.</p>
                    <hr style="margin:20px 0;"/>
                    <p><strong>KhajurKart Team</strong></p>

                    <!-- NOT SPAM -->
                    <div style="background:#fff3cd; padding:15px; border-radius:4px; margin:20px 0;">
                      <p style="margin:0; color:#856404; font-size:13px;">
                        📬 If this email is in spam, please mark it as 
                        <strong>"Not Spam"</strong> to receive future emails properly.
                      </p>
                    </div>

                    <!-- ADDRESS FOOTER -->
                    <div style="text-align:center; padding:15px 0; color:#999; font-size:11px;">
                      <p style="margin:0;">KhajurKart | 10-3-313/a, AR Raheem Residency, Hyderabad 500057</p>
                      <p style="margin:5px 0 0;">You received this because you requested a password reset at khajurkart.com</p>
                    </div>
                  </div>
                </div>
                """,
            }
        )
        print("✅ RESET EMAIL SENT")
    except Exception as e:
        print("❌ RESET EMAIL ERROR:", str(e))

    return {"message": "Reset link sent"}


@api_router.post("/auth/reset-password")
async def reset_password(reset_token: str, new_password: str):
    hashed = hashlib.sha256(reset_token.encode()).hexdigest()
    user = await db.users.find_one(
        {"reset_token": hashed, "reset_expiry": {"$gt": datetime.now(timezone.utc)}}
    )
    if not user:
        raise HTTPException(400, "Invalid or expired token")
    hashed_pwd = hash_password(new_password)
    await db.users.update_one(
        {"id": user["id"]},
        {
            "$set": {"password": hashed_pwd},
            "$unset": {"reset_token": "", "reset_expiry": ""},
        },
    )
    return {"message": "Password reset successful"}


@api_router.put("/user/profile")
async def update_user_profile(
    profile_data: ProfileUpdate,
    current_user: dict = Depends(get_current_user),
):
    name = profile_data.name.strip()

    if not name:
        raise HTTPException(
            status_code=400,
            detail="Name cannot be empty",
        )

    update_fields = {
        "name": name,
        "phone": (
            profile_data.phone.strip()
            if profile_data.phone
            else ""
        ),
    }

    await db.users.update_one(
        {"id": current_user["id"]},
        {"$set": update_fields},
    )

    updated_user = await db.users.find_one(
        {"id": current_user["id"]},
        {"_id": 0, "password": 0},
    )

    if updated_user is None:
        raise HTTPException(
            status_code=404,
            detail="User not found",
        )

    return {
        "message": "Profile updated successfully",
        "user": updated_user,
    }



@api_router.delete("/user/account")
async def delete_user_account(
    current_user: dict = Depends(get_current_user)
):
    """
    Delete the currently authenticated customer's account.
    Existing order records are preserved.
    """

    user_id = current_user.get("id")
    email = (current_user.get("email") or "").strip().lower()

    # Safety checks
    if not user_id:
        raise HTTPException(
            status_code=400,
            detail="Unable to identify your account."
        )

    # Never allow admin accounts to be deleted through this endpoint
    admin_emails = {
        "admin@khajurkart.com",
        "admin@khajurkart@gmail.com"
    }

    if email in admin_emails:
        raise HTTPException(
            status_code=403,
            detail="Administrator accounts cannot be deleted here."
        )

    # Delete only the authenticated user's record
    result = await db.users.delete_one({"id": user_id})

    if result.deleted_count == 0:
        raise HTTPException(
            status_code=404,
            detail="Account not found or already deleted."
        )

    return {
        "success": True,
        "message": "Your account has been deleted successfully."
    }



# ============ EMAIL RECEIVER (Admin Notification) ============


async def send_email(name, email, phone, message):
    try:
        # ✅ Check if bulk order
        is_bulk = "BULK ORDER ENQUIRY" in message

        if is_bulk:
            # Parse bulk order details
            parts = message.split(" | ")
            details = {}
            for part in parts:
                if ": " in part:
                    key, value = part.split(": ", 1)
                    details[key.strip()] = value.strip()

            html = f"""
            <!DOCTYPE html>
            <html>
            <body style="margin:0; padding:0; background:#f5f5f5; font-family:Arial, sans-serif;">
              <table width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td align="center" style="padding:40px 0;">
                    <table width="600" cellpadding="0" cellspacing="0" style="background:#ffffff; border-radius:8px; overflow:hidden;">

                      <!-- HEADER -->
                      <tr>
                        <td style="background:#064E3B; padding:30px; text-align:center;">
                          <h1 style="color:#C6A962; margin:0; font-size:28px;">KhajurKart</h1>
                          <p style="color:#ffffff; margin:5px 0 0; font-size:13px;">🛒 New Bulk Order Enquiry!</p>
                        </td>
                      </tr>

                      <!-- BODY -->
                      <tr>
                        <td style="padding:30px;">
                          <h2 style="color:#064E3B; margin:0 0 20px;">Bulk Order Details</h2>

                          <!-- ALERT BOX -->
                          <div style="background:#f0fdf4; border-left:4px solid #064E3B; padding:15px; margin:15px 0;">
                            <p style="margin:0; color:#064E3B; font-size:15px; font-weight:bold;">
                              New bulk order enquiry received!
                            </p>
                          </div>

                          <table width="100%" cellpadding="0" cellspacing="0">
                            <tr>
                              <td style="padding:10px 0; border-bottom:1px solid #f0f0f0;">
                                <p style="margin:0; color:#555; font-size:12px;">Customer Name</p>
                                <p style="margin:4px 0 0; color:#064E3B; font-size:15px; font-weight:bold;">{name}</p>
                              </td>
                            </tr>
                            <tr>
                              <td style="padding:10px 0; border-bottom:1px solid #f0f0f0;">
                                <p style="margin:0; color:#555; font-size:12px;">Email</p>
                                <p style="margin:4px 0 0; color:#064E3B; font-size:15px;">{email}</p>
                              </td>
                            </tr>
                            <tr>
                              <td style="padding:10px 0; border-bottom:1px solid #f0f0f0;">
                                <p style="margin:0; color:#555; font-size:12px;">Phone</p>
                                <p style="margin:4px 0 0; color:#064E3B; font-size:15px; font-weight:bold;">{phone}</p>
                              </td>
                            </tr>
                            <tr>
                              <td style="padding:10px 0; border-bottom:1px solid #f0f0f0;">
                                <p style="margin:0; color:#555; font-size:12px;">Business Name</p>
                                <p style="margin:4px 0 0; color:#333; font-size:15px;">{details.get('Business', 'N/A')}</p>
                              </td>
                            </tr>
                            <tr>
                              <td style="padding:10px 0; border-bottom:1px solid #f0f0f0;">
                                <p style="margin:0; color:#555; font-size:12px;">Business Type</p>
                                <p style="margin:4px 0 0; color:#333; font-size:15px;">{details.get('Type', 'N/A')}</p>
                              </td>
                            </tr>
                            <tr>
                              <td style="padding:10px 0; border-bottom:1px solid #f0f0f0;">
                                <p style="margin:0; color:#555; font-size:12px;">Products Needed</p>
                                <p style="margin:4px 0 0; color:#C6A962; font-size:15px; font-weight:bold;">{details.get('Products', 'N/A')}</p>
                              </td>
                            </tr>
                            <tr>
                              <td style="padding:10px 0; border-bottom:1px solid #f0f0f0;">
                                <p style="margin:0; color:#555; font-size:12px;">Quantity / Budget</p>
                                <p style="margin:4px 0 0; color:#064E3B; font-size:18px; font-weight:bold;">{details.get('Quantity', 'N/A')}</p>
                              </td>
                            </tr>
                            <tr>
                              <td style="padding:10px 0; border-bottom:1px solid #f0f0f0;">
                                <p style="margin:0; color:#555; font-size:12px;">Delivery Address</p>
                                <p style="margin:4px 0 0; color:#333; font-size:14px;">{details.get('Address', 'N/A')}</p>
                              </td>
                            </tr>
                            <tr>
                              <td style="padding:10px 0;">
                                <p style="margin:0; color:#555; font-size:12px;">Additional Message</p>
                                <p style="margin:4px 0 0; color:#333; font-size:14px;">{details.get('Message', 'N/A')}</p>
                              </td>
                            </tr>
                          </table>

                          <!-- CALL TO ACTION -->
                          <div style="text-align:center; margin:25px 0;">
                            <a href="tel:+91{phone}"
                               style="background:#064E3B; color:#C6A962; padding:14px 30px;
                                      text-decoration:none; border-radius:4px;
                                      font-weight:bold; font-size:14px;">
                              Call Customer Now
                            </a>
                          </div>

                        </td>
                      </tr>

                      <!-- FOOTER -->
                      <tr>
                        <td style="background:#064E3B; padding:20px; text-align:center;">
                          <p style="color:#C6A962; margin:0; font-size:13px;">© 2026 KhajurKart. All rights reserved.</p>
                        </td>
                      </tr>

                    </table>
                  </td>
                </tr>
              </table>
            </body>
            </html>
            """
            subject = f"🛒 Bulk Order Enquiry - {name} | {details.get('Quantity', '')}"

        else:
            # ✅ Regular contact message
            html = f"""
            <!DOCTYPE html>
            <html>
            <body style="margin:0; padding:0; background:#f5f5f5; font-family:Arial, sans-serif;">
              <table width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td align="center" style="padding:40px 0;">
                    <table width="600" cellpadding="0" cellspacing="0" style="background:#ffffff; border-radius:8px; overflow:hidden;">
                      <tr>
                        <td style="background:#064E3B; padding:30px; text-align:center;">
                          <h1 style="color:#C6A962; margin:0; font-size:28px;">KhajurKart</h1>
                          <p style="color:#ffffff; margin:5px 0 0; font-size:13px;">New Contact Message</p>
                        </td>
                      </tr>
                      <tr>
                        <td style="padding:40px 30px;">
                          <h2 style="color:#064E3B; margin:0 0 20px;">📩 New Contact Message</h2>
                          <table width="100%" cellpadding="0" cellspacing="0">
                            <tr>
                              <td style="padding:10px 0; border-bottom:1px solid #f0f0f0;">
                                <p style="margin:0; color:#555; font-size:13px;">Name</p>
                                <p style="margin:4px 0 0; color:#064E3B; font-size:15px; font-weight:bold;">{name}</p>
                              </td>
                            </tr>
                            <tr>
                              <td style="padding:10px 0; border-bottom:1px solid #f0f0f0;">
                                <p style="margin:0; color:#555; font-size:13px;">Email</p>
                                <p style="margin:4px 0 0; color:#064E3B; font-size:15px; font-weight:bold;">{email}</p>
                              </td>
                            </tr>
                            <tr>
                              <td style="padding:10px 0; border-bottom:1px solid #f0f0f0;">
                                <p style="margin:0; color:#555; font-size:13px;">Phone</p>
                                <p style="margin:4px 0 0; color:#064E3B; font-size:15px; font-weight:bold;">{phone}</p>
                              </td>
                            </tr>
                            <tr>
                              <td style="padding:10px 0;">
                                <p style="margin:0; color:#555; font-size:13px;">Message</p>
                                <p style="margin:4px 0 0; color:#333; font-size:14px; line-height:1.6;">{message}</p>
                              </td>
                            </tr>
                          </table>
                        </td>
                      </tr>
                      <tr>
                        <td style="background:#064E3B; padding:20px; text-align:center;">
                          <p style="color:#C6A962; margin:0; font-size:13px;">© 2026 KhajurKart. All rights reserved.</p>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>
            </body>
            </html>
            """
            subject = f"📩 New Contact Message - {name}"

        resend.Emails.send(
            {
                "from": "KhajurKart <contact@khajurkart.com>",
                "to": ["khajurkart@gmail.com"],
                "subject": subject,
                "html": html,
                "reply_to": email,
            }
        )
        logging.info("✅ ADMIN EMAIL SENT")
    except Exception as e:
        logging.error("❌ ADMIN EMAIL ERROR", exc_info=True)


# ============ SENDER EMAIL (Auto Reply to User) ============


async def send_auto_reply(name, email):
    try:
        html = f"""
        <!DOCTYPE html>
        <html>
        <body style="margin:0; padding:0; background:#f5f5f5; font-family:Arial, sans-serif;">
          <table width="100%" cellpadding="0" cellspacing="0">
            <tr>
              <td align="center" style="padding:40px 0;">
                <table width="600" cellpadding="0" cellspacing="0" style="background:#ffffff; border-radius:8px; overflow:hidden;">

                  <!-- HEADER -->
                  <tr>
                    <td style="background:#064E3B; padding:30px; text-align:center;">
                      <h1 style="color:#C6A962; margin:0; font-size:28px;">KhajurKart</h1>
                      <p style="color:#ffffff; margin:5px 0 0; font-size:13px;">Premium Dates, Dry Fruits & Spices</p>
                    </td>
                  </tr>

                  <!-- BODY -->
                  <tr>
                    <td style="padding:40px 30px; text-align:center;">
                      <div style="background:#f0fdf4; border-radius:50%; width:80px; height:80px; margin:0 auto 20px; display:flex; align-items:center; justify-content:center;">
                        <span style="font-size:40px;">🙏</span>
                      </div>
                      <h2 style="color:#064E3B; margin:0 0 15px;">Thank You for Contacting Us!</h2>
                      <p style="color:#333; font-size:15px;">Hi <strong>{name}</strong>,</p>
                      <p style="color:#555; font-size:14px; line-height:1.6;">
                        We have received your message successfully.<br/>
                        Our team will get back to you within <strong>24 hours</strong>.
                      </p>
                      <div style="background:#f9f9f9; border-left:4px solid #C6A962; padding:15px; margin:25px 0; text-align:left;">
                        <p style="margin:0; color:#555; font-size:13px;">📞 Need urgent help? Call us at</p>
                        <p style="margin:5px 0 0; color:#064E3B; font-size:16px; font-weight:bold;">+91 9133105000 | +91 9133805000</p>
                      </div>

                      <!-- NOT SPAM -->
                      <div style="background:#fff3cd; padding:15px; border-radius:4px; margin:20px 0; text-align:left;">
                        <p style="margin:0; color:#856404; font-size:13px;">
                          📬 If this email is in spam, please mark it as 
                          <strong>"Not Spam"</strong> to receive future emails properly.
                        </p>
                      </div>

                      <!-- ADDRESS FOOTER -->
                      <div style="text-align:center; padding:15px 0; color:#999; font-size:11px;">
                        <p style="margin:0;">KhajurKart | 10-3-313/a, AR Raheem Residency, Hyderabad 500057</p>
                        <p style="margin:5px 0 0;">You received this because you contacted us at khajurkart.com</p>
                      </div>
                    </td>
                  </tr>

                  <!-- FOOTER -->
                  <tr>
                    <td style="background:#064E3B; padding:20px; text-align:center;">
                      <p style="color:#C6A962; margin:0; font-size:13px;">© 2026 KhajurKart. All rights reserved.</p>
                      <p style="color:#ffffff; margin:5px 0 0; font-size:12px;">Hyderabad, Telangana 500057</p>
                    </td>
                  </tr>

                </table>
              </td>
            </tr>
          </table>
        </body>
        </html>
        """
        resend.Emails.send(
            {
                "from": "KhajurKart <contact@khajurkart.com>",
                "to": [email],
                "subject": "✅ We received your message - KhajurKart",
                "html": html,
            }
        )
        logging.info("✅ AUTO REPLY SENT")
    except Exception as e:
        logging.error("❌ AUTO REPLY ERROR", exc_info=True)


# ============ BULK ORDER AUTO REPLY ============


async def send_bulk_order_reply(name, email):
    try:
        html = f"""
        <!DOCTYPE html>
        <html>
        <body style="margin:0; padding:0; background:#f5f5f5; font-family:Arial, sans-serif;">
          <table width="100%" cellpadding="0" cellspacing="0">
            <tr>
              <td align="center" style="padding:40px 0;">
                <table width="600" cellpadding="0" cellspacing="0" style="background:#ffffff; border-radius:8px; overflow:hidden;">

                  <!-- HEADER -->
                  <tr>
                    <td style="background:#064E3B; padding:30px; text-align:center;">
                      <h1 style="color:#C6A962; margin:0; font-size:28px;">KhajurKart</h1>
                      <p style="color:#ffffff; margin:5px 0 0; font-size:13px;">Bulk Order Enquiry Received</p>
                    </td>
                  </tr>

                  <!-- BODY -->
                  <tr>
                    <td style="padding:40px 30px; text-align:center;">
                      <p style="font-size:50px; margin:0 0 20px;">🎉</p>
                      <h2 style="color:#064E3B; margin:0 0 15px;">Thank You for Your Bulk Enquiry!</h2>
                      <p style="color:#333; font-size:15px;">Hi <strong>{name}</strong>,</p>
                      <p style="color:#555; font-size:14px; line-height:1.6;">
                        We have received your bulk order enquiry successfully.<br/>
                        Our team will get back to you within <strong>2-4 hours</strong> with a custom quote.
                      </p>

                      <!-- CONTACT BOX -->
                      <div style="background:#f9f9f9; border-left:4px solid #C6A962; padding:20px; margin:25px 0; text-align:left;">
                        <p style="margin:0 0 10px; color:#555; font-size:13px; font-weight:bold;">Need urgent help?</p>
                        <p style="margin:0 0 8px; color:#064E3B; font-size:16px; font-weight:bold;">
                          📞 +91 9133105000 | +91 9133805000
                        </p>
                        <p style="margin:0; color:#064E3B; font-size:14px;">
                          💬 WhatsApp us for faster response
                        </p>
                      </div>

                      <!-- WHATSAPP BUTTON -->
                      <a href="https://wa.me/919133105000"
                         style="display:inline-block; background:#25D366; color:#ffffff;
                                padding:14px 30px; text-decoration:none; border-radius:4px;
                                font-weight:bold; font-size:14px; margin:10px 0;">
                        💬 Chat on WhatsApp
                      </a>

                      <!-- BENEFITS -->
                      <div style="margin:25px 0; text-align:left;">
                        <p style="color:#064E3B; font-weight:bold; margin:0 0 10px;">Your bulk order includes:</p>
                        <p style="color:#555; font-size:14px; margin:5px 0;">✓ Special bulk discount (up to 20%)</p>
                        <p style="color:#555; font-size:14px; margin:5px 0;">✓ Free delivery in Hyderabad</p>
                        <p style="color:#555; font-size:14px; margin:5px 0;">✓ Custom packaging available</p>
                        <p style="color:#555; font-size:14px; margin:5px 0;">✓ GST invoice provided</p>
                        <p style="color:#555; font-size:14px; margin:5px 0;">✓ COD & online payment accepted</p>
                      </div>

                    </td>
                  </tr>

                  <!-- FOOTER -->
                  <tr>
                    <td style="background:#064E3B; padding:20px; text-align:center;">
                      <p style="color:#C6A962; margin:0; font-size:13px;">© 2026 KhajurKart. All rights reserved.</p>
                      <p style="color:#ffffff; margin:5px 0 0; font-size:12px;">Hyderabad, Telangana 500057</p>
                    </td>
                  </tr>

                </table>
              </td>
            </tr>
          </table>
        </body>
        </html>
        """
        resend.Emails.send(
            {
                "from": "KhajurKart <contact@khajurkart.com>",
                "to": [email],
                "subject": "🛒 Bulk Order Enquiry Received - KhajurKart",
                "html": html,
            }
        )
        logging.info("✅ BULK ORDER REPLY SENT")
    except Exception as e:
        logging.error("❌ BULK ORDER REPLY ERROR", exc_info=True)


# ============ ORDER CONFIRMATION EMAIL ============


async def send_order_email(user_email, user_name, order_id, items, total):
    try:
        # Build items rows
        items_rows = ""
        for item in items:
            size = item.get("size", "")
            size_text = f" ({size})" if size else ""
            discount = item.get("discount", 0)
            original_price = item.get("original_price", item["price"])
            final_price = item["price"] * item["quantity"]

            items_rows += f"""
            <tr>
              <td style="padding:12px; border-bottom:1px solid #f0f0f0; color:#333; font-size:14px;">
                {item['product_name']}{size_text}
              </td>
              <td style="padding:12px; border-bottom:1px solid #f0f0f0; color:#555; font-size:14px; text-align:center;">
                {item['quantity']}
              </td>
              <td style="padding:12px; border-bottom:1px solid #f0f0f0; color:#555; font-size:14px; text-align:center;">
                <span style="text-decoration:line-through; color:#999;">₹{original_price}</span>
                <span style="color:#064E3B; font-weight:bold; margin-left:5px;">₹{item['price']}</span>
              </td>
              <td style="padding:12px; border-bottom:1px solid #f0f0f0; text-align:center;">
                <span style="background:#dcfce7; color:#16a34a; padding:2px 8px; border-radius:12px; font-size:12px;">{discount}% OFF</span>
              </td>
              <td style="padding:12px; border-bottom:1px solid #f0f0f0; color:#064E3B; font-size:14px; font-weight:bold; text-align:right;">
                ₹{final_price}
              </td>
            </tr>
            """

        html = f"""
        <!DOCTYPE html>
        <html>
        <body style="margin:0; padding:0; background:#f5f5f5; font-family:Arial, sans-serif;">
          <table width="100%" cellpadding="0" cellspacing="0">
            <tr>
              <td align="center" style="padding:40px 0;">
                <table width="600" cellpadding="0" cellspacing="0" style="background:#ffffff; border-radius:8px; overflow:hidden;">

                  <!-- HEADER -->
                  <tr>
                    <td style="background:#064E3B; padding:30px; text-align:center;">
                      <h1 style="color:#C6A962; margin:0; font-size:28px;">KhajurKart</h1>
                      <p style="color:#ffffff; margin:5px 0 0; font-size:13px;">Order Confirmation</p>
                    </td>
                  </tr>

                  <!-- SUCCESS BANNER -->
                  <tr>
                    <td style="background:#f0fdf4; padding:25px; text-align:center; border-bottom:2px solid #064E3B;">
                      <p style="font-size:40px; margin:0;">🎉</p>
                      <h2 style="color:#064E3B; margin:10px 0 5px;">Order Placed Successfully!</h2>
                      <p style="color:#555; margin:0; font-size:14px;">Thank you for shopping with KhajurKart</p>
                    </td>
                  </tr>

                  <!-- ORDER INFO -->
                  <tr>
                    <td style="padding:25px 30px;">
                      <p style="color:#333; font-size:15px;">Hi <strong>{user_name}</strong> 👋</p>
                      <p style="color:#555; font-size:14px;">Your order has been placed successfully and is being processed.</p>
                      
                      <div style="background:#f9f9f9; border-radius:8px; padding:15px; margin:15px 0;">
                        <p style="margin:0; color:#555; font-size:13px;">Order ID</p>
                        <p style="margin:5px 0 0; color:#064E3B; font-size:18px; font-weight:bold; letter-spacing:1px;">{order_id}</p>
                      </div>

                      <!-- ITEMS TABLE -->
                      <table width="100%" cellpadding="0" cellspacing="0" style="margin-top:20px; border:1px solid #f0f0f0; border-radius:8px; overflow:hidden;">
                        <tr style="background:#064E3B;">
                          <th style="padding:12px; color:#C6A962; font-size:13px; text-align:left;">Item</th>
                          <th style="padding:12px; color:#C6A962; font-size:13px; text-align:center;">Qty</th>
                          <th style="padding:12px; color:#C6A962; font-size:13px; text-align:center;">Price</th>
                          <th style="padding:12px; color:#C6A962; font-size:13px; text-align:center;">Discount</th>
                          <th style="padding:12px; color:#C6A962; font-size:13px; text-align:right;">Total</th>
                        </tr>
                        {items_rows}
                      </table>

                      <!-- TOTAL -->
                      <table width="100%" cellpadding="0" cellspacing="0" style="margin-top:15px;">
                        <tr>
                          <td style="padding:8px 0; color:#555; font-size:14px;">Delivery Charge</td>
                          <td style="padding:8px 0; color:#16a34a; font-size:14px; font-weight:bold; text-align:right;">FREE</td>
                        </tr>
                        <tr style="border-top:2px solid #064E3B;">
                          <td style="padding:12px 0; color:#064E3B; font-size:16px; font-weight:bold;">Grand Total</td>
                          <td style="padding:12px 0; color:#C6A962; font-size:22px; font-weight:bold; text-align:right;">₹{total}</td>
                        </tr>
                      </table>

                      <p style="color:#555; font-size:14px; margin-top:20px;">🚚 We will deliver your order soon!</p>

                      <!-- NOT SPAM -->
                      <div style="background:#fff3cd; padding:15px; border-radius:4px; margin:20px 0;">
                        <p style="margin:0; color:#856404; font-size:13px;">
                          📬 If this email is in spam, please mark it as 
                          <strong>"Not Spam"</strong> to receive future emails properly.
                        </p>
                      </div>

                      <!-- ADDRESS FOOTER -->
                      <div style="text-align:center; padding:15px 0; color:#999; font-size:11px;">
                        <p style="margin:0;">KhajurKart | 10-3-313/a, AR Raheem Residency, Hyderabad 500057</p>
                        <p style="margin:5px 0 0;">You received this because you placed an order at khajurkart.com</p>
                      </div>
                    </td>
                  </tr>

                  <!-- FOOTER -->
                  <tr>
                    <td style="background:#064E3B; padding:20px; text-align:center;">
                      <p style="color:#C6A962; margin:0; font-size:13px;">© 2026 KhajurKart. All rights reserved.</p>
                      <p style="color:#ffffff; margin:5px 0 0; font-size:12px;">📞 9133105000 | 9133805000 | khajurkart@gmail.com</p>
                    </td>
                  </tr>

                </table>
              </td>
            </tr>
          </table>
        </body>
        </html>
        """
        resend.Emails.send(
            {
                "from": "KhajurKart <contact@khajurkart.com>",
                "to": [user_email],
                "subject": f"🛒 Order Confirmed - {order_id} | KhajurKart",
                "html": html,
            }
        )
        logging.info("✅ ORDER EMAIL SENT")
    except Exception as e:
        logging.error("❌ ORDER EMAIL ERROR", exc_info=True)


# ============ ADMIN ORDER NOTIFICATION ============


async def send_admin_order_notification(
    order_id,
    customer_name,
    customer_email,
    shipping_address,
    items,
    total,
    payment_method,
):
    try:
        items_rows = ""
        for item in items:
            size = item.get("size", "")
            size_text = f" ({size})" if size else ""
            items_rows += f"""
            <tr>
              <td style="padding:10px; border-bottom:1px solid #f0f0f0; font-size:14px;">
                {item['product_name']}{size_text}
              </td>
              <td style="padding:10px; border-bottom:1px solid #f0f0f0; font-size:14px; text-align:center;">
                {item['quantity']}
              </td>
              <td style="padding:10px; border-bottom:1px solid #f0f0f0; font-size:14px; text-align:right; font-weight:bold; color:#064E3B;">
                Rs.{item['price'] * item['quantity']}
              </td>
            </tr>
            """

        html = f"""
        <!DOCTYPE html>
        <html>
        <body style="margin:0; padding:0; background:#f5f5f5; font-family:Arial, sans-serif;">
          <table width="100%" cellpadding="0" cellspacing="0">
            <tr>
              <td align="center" style="padding:40px 0;">
                <table width="600" cellpadding="0" cellspacing="0" style="background:#ffffff; border-radius:8px; overflow:hidden;">

                  <!-- HEADER -->
                  <tr>
                    <td style="background:#064E3B; padding:30px; text-align:center;">
                      <h1 style="color:#C6A962; margin:0; font-size:28px;">KhajurKart</h1>
                      <p style="color:#ffffff; margin:5px 0 0; font-size:13px;">New Order Received!</p>
                    </td>
                  </tr>

                  <!-- BODY -->
                  <tr>
                    <td style="padding:30px;">
                      <h2 style="color:#064E3B; margin:0 0 20px;">New Order Alert</h2>

                      <!-- ORDER ID -->
                      <div style="background:#f0fdf4; border-left:4px solid #064E3B; padding:15px; margin:15px 0;">
                        <p style="margin:0; color:#555; font-size:13px;">Order ID</p>
                        <p style="margin:5px 0 0; color:#064E3B; font-size:18px; font-weight:bold;">{order_id}</p>
                      </div>

                      <!-- CUSTOMER INFO -->
                      <table width="100%" cellpadding="0" cellspacing="0" style="margin:20px 0;">
                        <tr>
                          <td style="padding:10px 0; border-bottom:1px solid #f0f0f0;">
                            <p style="margin:0; color:#555; font-size:12px;">Customer Name</p>
                            <p style="margin:4px 0 0; color:#333; font-size:15px; font-weight:bold;">{customer_name}</p>
                          </td>
                        </tr>
                        <tr>
                          <td style="padding:10px 0; border-bottom:1px solid #f0f0f0;">
                            <p style="margin:0; color:#555; font-size:12px;">Customer Email</p>
                            <p style="margin:4px 0 0; color:#333; font-size:15px;">{customer_email}</p>
                          </td>
                        </tr>
                        <tr>
                          <td style="padding:10px 0; border-bottom:1px solid #f0f0f0;">
                            <p style="margin:0; color:#555; font-size:12px;">Payment Method</p>
                            <p style="margin:4px 0 0; color:#333; font-size:15px; font-weight:bold; text-transform:uppercase;">{payment_method}</p>
                          </td>
                        </tr>
                        <tr>
                          <td style="padding:10px 0; border-bottom:1px solid #f0f0f0;">
                            <p style="margin:0; color:#555; font-size:12px;">Delivery Address</p>
                            <p style="margin:4px 0 0; color:#333; font-size:14px;">
                              {shipping_address.get('address', '')},
                              {shipping_address.get('city', '')},
                              {shipping_address.get('state', '')} -
                              {shipping_address.get('pincode', '')}
                            </p>
                            <p style="margin:4px 0 0; color:#333; font-size:14px;">
                              Phone: {shipping_address.get('phone', '')}
                            </p>
                          </td>
                        </tr>
                      </table>

                      <!-- ITEMS TABLE -->
                      <h3 style="color:#064E3B; margin:20px 0 10px;">Order Items:</h3>
                      <table width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #f0f0f0; border-radius:8px; overflow:hidden;">
                        <tr style="background:#064E3B;">
                          <th style="padding:10px; color:#C6A962; font-size:13px; text-align:left;">Item</th>
                          <th style="padding:10px; color:#C6A962; font-size:13px; text-align:center;">Qty</th>
                          <th style="padding:10px; color:#C6A962; font-size:13px; text-align:right;">Amount</th>
                        </tr>
                        {items_rows}
                      </table>

                      <!-- TOTAL -->
                      <div style="background:#f9f9f9; padding:15px; margin:20px 0; text-align:right;">
                        <p style="margin:0; color:#555; font-size:14px;">Delivery: <span style="color:#16a34a; font-weight:bold;">FREE</span></p>
                        <p style="margin:10px 0 0; color:#064E3B; font-size:20px; font-weight:bold;">
                          Grand Total: Rs.{total}
                        </p>
                      </div>

                      <!-- ACTION BUTTON -->
                      <div style="text-align:center; margin:25px 0;">
                        <a href="https://www.khajurkart.com/admin/orders"
                           style="background:#064E3B; color:#C6A962; padding:14px 30px;
                                  text-decoration:none; border-radius:4px;
                                  font-weight:bold; font-size:14px;">
                          View Order in Admin Panel
                        </a>
                      </div>

                    </td>
                  </tr>

                  <!-- FOOTER -->
                  <tr>
                    <td style="background:#064E3B; padding:20px; text-align:center;">
                      <p style="color:#C6A962; margin:0; font-size:13px;">KhajurKart Admin Notification</p>
                    </td>
                  </tr>

                </table>
              </td>
            </tr>
          </table>
        </body>
        </html>
        """

        resend.Emails.send(
            {
                "from": "KhajurKart <contact@khajurkart.com>",
                "to": ["khajurkart@gmail.com"],
                "subject": f"New Order Received - {order_id} | Rs.{total}",
                "html": html,
                "headers": {"X-Priority": "1", "Importance": "high"},
            }
        )
        logging.info("✅ ADMIN ORDER EMAIL SENT")
    except Exception as e:
        logging.error("❌ ADMIN ORDER EMAIL ERROR", exc_info=True)


# ============ CONTACT ROUTES ============


@api_router.post("/contact")
async def contact_form(data: ContactForm):
    name = data.name
    email = data.email
    phone = data.phone
    message = data.message
    await db.contacts.insert_one(
        {
            "name": name,
            "email": email,
            "phone": phone,
            "message": message,
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
    )
    # ✅ Send admin email
    await send_email(name, email, phone, message)
    # ✅ Send different reply based on type
    if "BULK ORDER ENQUIRY" in message:
        await send_bulk_order_reply(name, email)
    else:
        await send_auto_reply(name, email)
    return {"message": "Message received successfully"}


# =========== MULTI-ADDRESS SUPPORT ROUTES ============


@api_router.post("/user/address")
async def add_address(address: dict, current_user: dict = Depends(get_current_user)):
    await db.users.update_one(
        {"id": current_user["id"]}, {"$push": {"addresses": address}}
    )
    return {"message": "Address added"}


@api_router.get("/user/address")
async def get_addresses(current_user: dict = Depends(get_current_user)):
    user = await db.users.find_one(
        {"id": current_user["id"]}, {"_id": 0, "addresses": 1}
    )
    return user.get("addresses", [])


@api_router.delete("/user/address/{index}")
async def delete_address(index: int, current_user: dict = Depends(get_current_user)):
    await db.users.update_one(
        {"id": current_user["id"]}, {"$unset": {f"addresses.{index}": 1}}
    )
    await db.users.update_one(
        {"id": current_user["id"]}, {"$pull": {"addresses": None}}
    )
    return {"message": "Address removed"}


@api_router.put("/user/address/default/{index}")
async def set_default_address(
    index: int, current_user: dict = Depends(get_current_user)
):
    user = await db.users.find_one({"id": current_user["id"]})

    addresses = user.get("addresses", [])

    if index < 0 or index >= len(addresses):
        raise HTTPException(400, "Invalid index")

    # remove default from all
    for addr in addresses:
        addr["isDefault"] = False

    # set selected as default
    addresses[index]["isDefault"] = True

    await db.users.update_one(
        {"id": current_user["id"]}, {"$set": {"addresses": addresses}}
    )

    return {"message": "Default address updated"}


# ==================== INVOICE PDF DOWNLOAD ========================


def generate_invoice(order):
    file_path = f"/tmp/invoice_{order['id']}.pdf"
    c = canvas.Canvas(file_path, pagesize=letter)
    width, height = letter
    # 🎨 DARK GREEN THEME
    header_color = colors.HexColor("#064E3B")  # dark green
    light_line = colors.HexColor("#A7F3D0")  # light green

    # ================= HEADER =================

    c.setFillColor(header_color)
    c.rect(0, height - 160, width, 160, fill=1)

    # 📄 INVOICE (moved below logo properly)

    c.setFillColor(colors.white)
    c.setFont("Helvetica-Bold", 24)
    c.drawString(40, height - 130, "INVOICE")

    # 🏢 COMPANY DETAILS (RIGHT)

    c.setFont("Helvetica-Bold", 16)
    c.drawRightString(width - 40, height - 50, "KhajurKart")
    c.setFont("Helvetica", 10)
    c.drawRightString(width - 40, height - 70, "Numbers: 9133105000 | 9133805000")
    c.drawRightString(width - 40, height - 85, "Email: khajurkart@gmail.com")

    # ✅ FULL ADDRESS (multi-line)

    c.setFont("Helvetica", 9)
    c.drawRightString(width - 40, height - 100, "10-3-313/a, AR Raheem Residency")
    c.drawRightString(width - 40, height - 112, "Beside Govt IASE College")
    c.drawRightString(width - 40, height - 124, "Potti Sriramulu Nagar")
    c.drawRightString(width - 40, height - 136, "Vijaya Nagar Colony")
    c.drawRightString(width - 40, height - 148, "Hyderabad, Telangana 500057")

    # ================= LINE =================

    c.setStrokeColor(light_line)
    c.line(40, height - 170, width - 40, height - 170)

    # ================= BILL TO =================

    c.setFillColor(colors.black)
    c.setFont("Helvetica-Bold", 11)
    c.drawString(40, height - 190, "Bill To:")
    c.setFont("Helvetica", 10)
    c.drawString(40, height - 205, order["customer_name"])
    c.drawString(40, height - 220, order["customer_email"])

    # ================= ORDER INFO =================

    c.setFont("Helvetica-Bold", 11)
    c.drawRightString(width - 40, height - 190, f"Order ID: {order['id']}")
    c.drawRightString(width - 40, height - 205, f"Date: {order['created_at'][:10]}")

    # ================= LINE =================

    c.line(40, height - 255, width - 40, height - 255)

    # ================= TABLE =================

    def draw_table_header(header_y):
        c.setFillColor(header_color)
        c.rect(40, header_y, width - 80, 25, fill=1)
        c.setFillColor(colors.white)
        c.setFont("Helvetica-Bold", 10)
        c.drawString(45, header_y + 8, "S.No")
        c.drawString(80, header_y + 8, "Item Name")
        c.drawString(260, header_y + 8, "Qty")
        c.drawString(310, header_y + 8, "Price")
        c.drawString(380, header_y + 8, "Disc %")
        c.drawString(440, header_y + 8, "Final Amount")
        return header_y - 30

    def start_continued_page():
        c.showPage()
        next_y = draw_table_header(height - 55)
        c.setFillColor(colors.black)
        c.setFont("Helvetica", 10)
        return next_y

    y = draw_table_header(height - 275)

    # ================= ITEMS =================

    c.setFillColor(colors.black)
    c.setFont("Helvetica", 10)

    total_delivery = float(order.get("delivery_charges", 0) or 0)
    grand_total = float(order["total_amount"])
    items_total = round(grand_total - total_delivery, 2)
    discount_amount = float(order.get("discount_amount", 0) or 0)
    saved_subtotal = order.get("product_subtotal")
    product_subtotal = float(
        saved_subtotal if saved_subtotal is not None else items_total + discount_amount
    )
    totals_bottom = 140 if discount_amount > 0 else 100
    delivery_fee_status = order.get("delivery_fee_status")
    if total_delivery > 0:
        delivery_text = f"Rs.{total_delivery:g}"
    elif delivery_fee_status == "free":
        delivery_text = "FREE"
    elif delivery_fee_status in ("confirmed", "awaiting_customer_confirmation"):
        delivery_text = "Rs.0"
    else:
        delivery_text = "Pending confirmation"
    items = order["items"]

    for i, item in enumerate(items, start=1):
        discount = item.get("discount", 0)
        original = item.get("original_price", item["price"])
        quantity = item["quantity"]
        size = item.get("size", "")
        item_name = f"{item['product_name']} ({size})"
        wrapped_name = textwrap.wrap(
            item_name, width=25, break_long_words=True, break_on_hyphens=True
        ) or [item_name]

        # Character limits alone do not account for unusually wide PDF glyphs.
        item_name_lines = []
        for line in wrapped_name:
            while pdfmetrics.stringWidth(line, "Helvetica", 10) > 175:
                split_at = min(25, len(line))
                while split_at > 1 and pdfmetrics.stringWidth(
                    line[:split_at], "Helvetica", 10
                ) > 175:
                    split_at -= 1
                word_boundary = line[:split_at].rfind(" ")
                if word_boundary > 0:
                    split_at = word_boundary
                item_name_lines.append(line[:split_at])
                line = line[split_at:].lstrip()
            item_name_lines.append(line)

        # ✅ FINAL PRICE
        final_price = item["price"] * quantity

        line_height = 12
        line_index = 0
        item_started = False
        while line_index < len(item_name_lines):
            row_height = max(
                20, (len(item_name_lines) - line_index) * line_height + 8
            )
            if not item_started and y - row_height < totals_bottom:
                y = start_continued_page()

            available_lines = max(
                1, int((y - totals_bottom - 8) // line_height)
            )
            page_lines = item_name_lines[line_index:line_index + available_lines]
            page_row_height = max(20, len(page_lines) * line_height + 8)

            if not item_started:
                c.drawString(45, y, str(i))
                numeric_y = y - (len(page_lines) - 1) * line_height / 2
                c.drawString(265, numeric_y, str(quantity))
                c.drawString(305, numeric_y, f"Rs.{original}")
                c.drawString(390, numeric_y, f"{discount}%")
                c.drawString(450, numeric_y, f"Rs.{final_price}")  # ✅ FIXED

            for page_line_index, line in enumerate(page_lines):
                c.drawString(80, y - page_line_index * line_height, line)

            line_index += len(page_lines)
            y -= page_row_height
            item_started = True

            if line_index < len(item_name_lines):
                y = start_continued_page()

        # ✅ DRAW LINE ONLY IF NOT LAST ITEM
        if i < len(items):
            c.setStrokeColor(colors.black)
            c.setDash(3, 2)
            c.line(40, y, width - 40, y)
            c.setDash()

            y -= 20

    # ================= TOTAL =================

    c.line(40, y, width - 40, y)
    c.setFont("Helvetica-Bold", 12)
    if discount_amount > 0:
        c.drawRightString(
            width - 40, y - 20, f"Items Subtotal: Rs.{product_subtotal:g}"
        )
        c.drawRightString(
            width - 40, y - 40, f"Coupon Discount: -Rs.{discount_amount:g}"
        )
        c.drawRightString(width - 40, y - 60, f"Items Total: Rs.{items_total:g}")
        c.drawRightString(width - 40, y - 80, f"Delivery: {delivery_text}")
        c.drawRightString(
            width - 40, y - 100, f"Grand Total: Rs.{grand_total:g}"
        )
    else:
        c.drawRightString(width - 40, y - 20, f"Items Total: Rs.{items_total:g}")
        c.drawRightString(width - 40, y - 40, f"Delivery: {delivery_text}")
        c.drawRightString(width - 40, y - 60, f"Grand Total: Rs.{grand_total:g}")
    c.save()
    return file_path


# ============ CATEGORY ROUTES ============


# @api_router.get("/categories", response_model=List[Category])
# async def get_categories():
#    categories = await db.categories.find({}, {"_id": 0}).to_list(100)
#    return categories


@api_router.get("/categories")
async def get_categories(response: Response):
    response.headers["Cache-Control"] = "public, max-age=3600"  # 1 hour cache
    categories = await db.categories.find({}, {"_id": 0}).to_list(100)
    return categories


@api_router.post("/admin/categories")
async def create_category(category: Category, admin: dict = Depends(get_admin_user)):
    await db.categories.insert_one(category.dict())
    return category


# ============ PRODUCT ROUTES ============

# Never expose wholesale cost, profit, or pricing-calculation internals to
# customer-facing product, search, or cart responses.
PRIVATE_SIZE_PRICING_FIELDS = {
    "cost_price",
    "base_cost_price",
    "base_price",
    "profit_percentage",
    "profit_amount",
    "razorpay_adjustment",
    "price_before_rounding",
}


def public_product_data(product):
    safe_product = hydrate_product_images(dict(product))
    safe_product["sizes"] = [
        {
            key: value
            for key, value in dict(size).items()
            if key not in PRIVATE_SIZE_PRICING_FIELDS
        }
        for size in (safe_product.get("sizes") or [])
    ]
    return safe_product

# KhajurKart product pricing:
# Profit markup calculation is temporarily disabled.
# PRODUCT_PROFIT_MARKUP_RATE = 0.35
# Keep the existing 2.36% Razorpay price adjustment and custom rounding active.
PRODUCT_PRICE_UPLIFT_RATE = 0.0236

VARIATION_TYPES = {"weight", "unit", "bulk_unit", "ml"}
DEFAULT_UNIT_SIZES = ["1 Unit"]
DEFAULT_BULK_SIZES = ["50 Pouches"]
DEFAULT_ML_SIZES = ["50 ML"]


def parse_variation_value(display_value):
    import re
    match = re.search(r"\d+(?:\.\d+)?", str(display_value or "").replace(",", "").strip())
    return float(match.group()) if match else 0


def normalize_variation_size(size, variation_type="weight"):
    size = dict(size)
    display = str(size.get("weight") or "").strip()
    if not display:
        return size

    if variation_type == "unit":
        unit = "unit"
    elif variation_type == "bulk_unit":
        unit = "unit"
    elif variation_type == "ml":
        unit = "ml"
    else:
        unit = "g" if display.lower().endswith("g") or display.lower().endswith("kg") else variation_type

    size["weight"] = display
    size["value"] = size.get("value", parse_variation_value(display))
    size["unit"] = unit
    size["cost_price"] = _money(size.get("cost_price", size.get("base_cost_price", 0)))
    size["price"] = _money(size.get("price", 0))
    size["original_price"] = _money(size.get("original_price", 0)) if size.get("original_price") is not None else 0
    size["stock"] = max(0, int(size.get("stock", 0)))
    size["is_available"] = bool(size.get("is_available", True))
    return size


def _money(value):
    return round(float(value or 0), 2)


def round_khajurkart_price(value):
    """
    Custom rounding requested by KhajurKart:
    - Decimal part below .50: round down to the lower multiple of ₹10.
    - Decimal part .50 or above: use the same decade's ₹9 ending.
    Examples: 122.40 -> 120, 122.50 -> 129,
              142.40 -> 140, 142.50 -> 149.
    """
    amount = max(0.0, float(value or 0))
    whole_rupees = int(amount)
    decimal_part = amount - whole_rupees
    lower_ten = (whole_rupees // 10) * 10

    if decimal_part < 0.50:
        return float(lower_ten)

    return float(lower_ten + 9)


def apply_product_price_uplift(sizes):
    """
    Kept under the existing helper name so the current create/update routes
    continue to call it. Each size now receives a cost price and a calculated
    customer-facing selling price.
    """
    adjusted_sizes = []

    for size in sizes or []:
        size = dict(size)

        # New Admin Products sends cost_price. The fallbacks keep older API
        # clients from failing, but newly edited products should use cost_price.
        cost_price = _money(
            size.get("cost_price", size.get("base_cost_price", size.get("base_price", size.get("price", 0))))
        )

        # 35% profit markup calculation is intentionally disabled for now.
        # profit_amount = round(cost_price * PRODUCT_PROFIT_MARKUP_RATE + 1e-9, 2)
        # price_after_profit = round(cost_price + profit_amount, 2)

        # Apply only the existing 2.36% Razorpay adjustment to cost price.
        profit_amount = 0.0
        price_after_profit = cost_price
        razorpay_adjustment = round(
            price_after_profit * PRODUCT_PRICE_UPLIFT_RATE + 1e-9, 2
        )
        price_before_rounding = round(price_after_profit + razorpay_adjustment, 2)
        selling_price = round_khajurkart_price(price_before_rounding)

        size["cost_price"] = cost_price
        size["profit_percentage"] = 0
        size["profit_amount"] = profit_amount
        size["razorpay_adjustment"] = razorpay_adjustment
        size["price_before_rounding"] = price_before_rounding
        size["price"] = selling_price

        # Keep the optional crossed-out/original price behavior separate from
        # the cost-based selling-price calculation.
        base_original_price = size.get(
            "base_original_price", size.get("original_price")
        )
        if base_original_price is not None:
            base_original_price = _money(base_original_price)
            size["base_original_price"] = base_original_price
            size["original_price"] = round(
                base_original_price * (1 + PRODUCT_PRICE_UPLIFT_RATE) + 1e-9, 2
            )
        else:
            size["original_price"] = selling_price

        adjusted_sizes.append(size)

    return adjusted_sizes


def apply_product_top_level_price_uplift(product_data):
    base_original_price = product_data.get(
        "base_original_price", product_data.get("original_price")
    )
    if base_original_price is not None:
        base_original_price = _money(base_original_price)
        product_data["base_original_price"] = base_original_price
        product_data["original_price"] = round(
            base_original_price * (1 + PRODUCT_PRICE_UPLIFT_RATE) + 1e-9, 2
        )
    return product_data



def serialize(product):
    product["_id"] = str(product["_id"])
    return product


# @api_router.get("/products", response_model=List[Product])
# async def get_products(category: Optional[str] = None, featured: Optional[bool] = None):
@api_router.get("/products")
async def get_products(
    response: Response, category: Optional[str] = None, featured: Optional[bool] = None
):
    response.headers["Cache-Control"] = "public, max-age=300"  # 5 min cache
    try:
        query = {}
        if category:
            query["category"] = category
        if featured is not None:
            query["featured"] = featured

        products = await db.products.find(query, {"_id": 0}).to_list(1000)
        for p in products:
            sizes = p.get("sizes") or []

            if len(sizes) > 0:
                selected_size = sizes[0]

                price = selected_size.get("price", 0)
                original_price = selected_size.get("original_price")
                if not original_price:
                    original_price = p.get("original_price", price)

                p["price"] = price
                p["original_price"] = original_price

                if original_price > price:
                    p["discount"] = round(
                        ((original_price - price) / original_price) * 100
                    )
                else:
                    p["discount"] = 0
            else:
                # 👇 fallback if no sizes
                price = p.get("price", 0)
                original_price = p.get("original_price") or price

                p["price"] = price

                if original_price > price:
                    p["discount"] = round(
                        ((original_price - price) / original_price) * 100
                    )
                else:
                    p["discount"] = 0

        return [public_product_data(product) for product in products]

    except Exception as e:
        print("❌ PRODUCT ERROR:", str(e))
        raise HTTPException(status_code=500, detail=str(e))


@api_router.get("/products/{product_id}", response_model=Product)
async def get_product(product_id: str):
    product = await db.products.find_one({"id": product_id}, {"_id": 0})
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")
    return public_product_data(product)


@api_router.get("/products/{product_id}/structured-data")
async def get_product_structured_data(product_id: str):
    """Returns Google-compliant JSON-LD structured data for a product directly from the database."""
    import re
    from urllib.parse import quote

    product = await db.products.find_one({"id": product_id}, {"_id": 0})
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")

    safe_product = public_product_data(product)
    reviews = await db.reviews.find({"product_id": product_id}, {"_id": 0}).to_list(100)

    site_url = "https://www.khajurkart.com"
    org_id = f"{site_url}/#organization"
    product_url = f"{site_url}/product/{quote(str(safe_product['id']), safe='')}"

    def _strip_html(text):
        return re.sub(r"\s+", " ", re.sub(r"<[^>]*>", " ", str(text or ""))).strip()

    def _slugify(label):
        return re.sub(r"[^a-z0-9]+", "-", str(label or "default").lower()).strip("-") or "default"

    images = []
    seen = set()
    for candidate in ([safe_product.get("image")] + [
        (img.get("url") if isinstance(img, dict) else img)
        for img in (safe_product.get("images") or [])
    ]):
        if isinstance(candidate, str) and candidate.strip():
            u = candidate.strip()
            abs_u = u if re.match(r"^https?://", u, re.I) else f"{site_url}{'' if u.startswith('/') else '/'}{u}"
            if abs_u not in seen:
                seen.add(abs_u)
                images.append(abs_u)

    description = _strip_html(safe_product.get("description"))
    sizes = safe_product.get("sizes") or []

    valid_reviews = [
        r for r in reviews
        if isinstance(r, dict) and isinstance(r.get("rating"), (int, float)) and 1 <= r["rating"] <= 5
    ]
    review_fields = {}
    if valid_reviews:
        avg = round(sum(r["rating"] for r in valid_reviews) / len(valid_reviews), 1)
        review_fields["aggregateRating"] = {
            "@type": "AggregateRating",
            "ratingValue": avg,
            "reviewCount": len(valid_reviews),
            "bestRating": 5,
            "worstRating": 1,
        }
        review_fields["review"] = [
            {
                "@type": "Review",
                "author": {"@type": "Person", "name": r.get("user_name") or "Verified Customer"},
                **({"reviewBody": _strip_html(r["comment"])} if r.get("comment") else {}),
                "reviewRating": {
                    "@type": "Rating",
                    "ratingValue": r["rating"],
                    "bestRating": 5,
                    "worstRating": 1,
                },
            }
            for r in valid_reviews[:10]
        ]

    base_common = {
        "name": safe_product.get("name", ""),
        **({"description": description} if description else {}),
        **({"image": images} if images else {}),
        "brand": {"@type": "Brand", "name": "KhajurKart"},
        **({"category": safe_product["category"]} if safe_product.get("category") else {}),
    }

    if len(sizes) > 1:
        var_type = safe_product.get("variation_type") or "weight"
        is_weight = var_type == "weight"
        has_variant = []
        for s in sizes:
            label = str(s.get("weight") or s.get("label") or "").strip()
            if not label:
                continue
            slug = _slugify(label)
            v_stock = s.get("stock") if s.get("stock") is not None else safe_product.get("stock", 0)
            v_price = float(s.get("price") if s.get("price") is not None else (safe_product.get("price") or 0))
            has_variant.append({
                "@type": "Product",
                "@id": f"{product_url}#variant-{slug}",
                "name": f"{safe_product['name']} - {label}",
                "sku": f"{safe_product['id']}-{slug}",
                ("weight" if is_weight else "size"): label,
                **base_common,
                "offers": {
                    "@type": "Offer",
                    "url": product_url,
                    "priceCurrency": "INR",
                    "price": f"{v_price:.2f}",
                    "availability": "https://schema.org/InStock" if float(v_stock or 0) > 0 else "https://schema.org/OutOfStock",
                    "itemCondition": "https://schema.org/NewCondition",
                    "seller": {"@id": org_id},
                },
            })

        product_ld = {
            "@context": "https://schema.org",
            "@type": "ProductGroup",
            "@id": f"{product_url}#product-group",
            "productGroupID": safe_product["id"],
            "url": product_url,
            "variesBy": "https://schema.org/weight" if is_weight else "https://schema.org/size",
            **base_common,
            "hasVariant": has_variant,
            **review_fields,
        }
    else:
        single = sizes[0] if sizes else {}
        s_price = float(single.get("price") if single.get("price") is not None else (safe_product.get("price") or 0))
        s_stock = single.get("stock") if single.get("stock") is not None else safe_product.get("stock", 0)
        product_ld = {
            "@context": "https://schema.org",
            "@type": "Product",
            "@id": f"{product_url}#product",
            "sku": safe_product["id"],
            "url": product_url,
            **base_common,
            "offers": {
                "@type": "Offer",
                "url": product_url,
                "priceCurrency": "INR",
                "price": f"{s_price:.2f}",
                "availability": "https://schema.org/InStock" if float(s_stock or 0) > 0 else "https://schema.org/OutOfStock",
                "itemCondition": "https://schema.org/NewCondition",
                "seller": {"@id": org_id},
            },
            **review_fields,
        }

    breadcrumb_items = [
        {"@type": "ListItem", "position": 1, "name": "Home", "item": f"{site_url}/"},
        {"@type": "ListItem", "position": 2, "name": "Products", "item": f"{site_url}/products"},
    ]
    if safe_product.get("category"):
        breadcrumb_items.append({
            "@type": "ListItem",
            "position": len(breadcrumb_items) + 1,
            "name": safe_product["category"],
            "item": f"{site_url}/products?category={quote(str(safe_product['category']), safe='')}",
        })
    breadcrumb_items.append({
        "@type": "ListItem",
        "position": len(breadcrumb_items) + 1,
        "name": safe_product["name"],
        "item": product_url,
    })

    breadcrumb_ld = {
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        "itemListElement": breadcrumb_items,
    }

    return {"product": product_ld, "breadcrumb": breadcrumb_ld}


@api_router.get("/search")
async def search_products(q: str):
    if not q:
        return []

    # Case-insensitive search in product name and description
    products = await db.products.find(
        {
            "$or": [
                {"name": {"$regex": q, "$options": "i"}},
                {"description": {"$regex": q, "$options": "i"}},
            ]
        },
        {"_id": 0},
    ).to_list(50)

    return [public_product_data(product) for product in products]


@api_router.post("/products")
async def create_product(
    product: Product, admin: dict = Depends(get_admin_user)
):  # ✅ Admin only
    data = product.dict()
    await db.products.insert_one(data)
    return data


# ============ REVIEW ROUTES ============


@api_router.get("/reviews/{product_id}")
async def get_reviews(product_id: str):
    reviews = await db.reviews.find({"product_id": product_id}, {"_id": 0}).to_list(100)
    return reviews


@api_router.post("/reviews")
async def add_review(review: Review):
    await db.reviews.insert_one(review.dict())
    return {"message": "Review added"}


# ============ CART ROUTES ============


@api_router.get("/cart")
async def get_cart(current_user: dict = Depends(get_current_user)):
    cart = await db.carts.find_one({"user_id": current_user["id"]}, {"_id": 0})

    if not cart:
        return {"user_id": current_user["id"], "items": []}

    # Populate product details
    for item in cart["items"]:
        product = await db.products.find_one({"id": item["product_id"]}, {"_id": 0})
        if product:
            sizes = product.get("sizes") or []

            if sizes:
                selected_size = item.get("size")

                size_data = next(
                    (s for s in sizes if s.get("weight") == selected_size),
                    sizes[0],  # fallback
                )

                product["price"] = size_data.get("price", 0)
                product["original_price"] = size_data.get(
                    "original_price", product["price"]
                )
            else:
                product["price"] = product.get("price", 0)
            item["product"] = public_product_data(product)
            item["variation_type"] = product.get("variation_type", "weight")

    return cart


@api_router.post("/cart/add")
async def add_to_cart(
    cart_item: CartItem, current_user: dict = Depends(get_current_user)
):
    # Check if product exists
    product = await db.products.find_one({"id": cart_item.product_id})
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")

    sizes = product.get("sizes") or []
    if sizes:
        selected_size = cart_item.size or sizes[0].get("weight")
        size_data = next((s for s in sizes if s.get("weight") == selected_size), None)
        if not size_data:
            raise HTTPException(status_code=400, detail="Invalid size selected")
        if not size_data.get("is_available", True):
            raise HTTPException(status_code=400, detail="This variation is out of stock")
        if int(size_data.get("stock", 0)) < cart_item.quantity:
            raise HTTPException(status_code=400, detail="Insufficient stock for this variation")

    # Get or create cart
    cart = await db.carts.find_one({"user_id": current_user["id"]})
    if not cart:
        cart = {"user_id": current_user["id"], "items": []}

    # Check if item already in cart
    item_exists = False
    for item in cart["items"]:
        if (
            item["product_id"] == cart_item.product_id
            and item["size"] == cart_item.size  # ✅ FIXED
        ):
            if sizes:
                selected_size = cart_item.size or sizes[0].get("weight")
                size_data = next((s for s in sizes if s.get("weight") == selected_size), None)
                if size_data and int(size_data.get("stock", 0)) < int(item.get("quantity", 0)) + cart_item.quantity:
                    raise HTTPException(status_code=400, detail="Insufficient stock for this variation")
            item["quantity"] += cart_item.quantity
            item_exists = True
            break

    if not item_exists:
        cart["items"].append(
            {
                "product_id": cart_item.product_id,
                "quantity": cart_item.quantity,
                "size": cart_item.size,  # ✅ FIXED
                "variation_type": product.get("variation_type", "weight"),
            }
        )

    # Update cart
    await db.carts.update_one(
        {"user_id": current_user["id"]}, {"$set": cart}, upsert=True
    )

    return {"message": "Item added to cart"}


@api_router.post("/cart/update")
async def update_cart_item(
    cart_item: CartItem, current_user: dict = Depends(get_current_user)
):
    cart = await db.carts.find_one({"user_id": current_user["id"]})

    if not cart:
        raise HTTPException(status_code=404, detail="Cart not found")

    # Update quantity
    for item in cart["items"]:
        if (
            item["product_id"] == cart_item.product_id
            and item.get("size") == cart_item.size
        ):
            item["quantity"] = cart_item.quantity
            item["size"] = cart_item.size
            item["variation_type"] = cart_item.variation_type or item.get("variation_type", "weight")
            break

    await db.carts.update_one(
        {"user_id": current_user["id"]}, {"$set": {"items": cart["items"]}}
    )

    return {"message": "Cart updated"}


@api_router.delete("/cart/remove/{product_id}")
async def remove_from_cart(
    product_id: str,
    size: Optional[str] = None,
    current_user: dict = Depends(get_current_user),
):
    cart = await db.carts.find_one({"user_id": current_user["id"]})

    if not cart:
        raise HTTPException(status_code=404, detail="Cart not found")

    # Remove item
    cart["items"] = [
        item for item in cart["items"]
        if not (
            item["product_id"] == product_id
            and (size is None or item.get("size") == size)
        )
    ]

    await db.carts.update_one(
        {"user_id": current_user["id"]}, {"$set": {"items": cart["items"]}}
    )

    return {"message": "Item removed from cart"}


@api_router.delete("/cart/clear")
async def clear_cart(current_user: dict = Depends(get_current_user)):
    await db.carts.update_one({"user_id": current_user["id"]}, {"$set": {"items": []}})
    return {"message": "Cart cleared"}


# ============ ORDER ROUTES ============


@api_router.post("/orders")
async def create_order(
    order_data: CreateOrder, current_user: dict = Depends(get_current_user)
):
    order_id = f"KK-{uuid.uuid4().hex[:10].upper()}"

    # Validate products and reserve stock.
    items_with_discount = []
    product_subtotal = 0.0
    for item in order_data.items:
        product = await db.products.find_one({"id": item.product_id}, {"_id": 0})
        if not product:
            raise HTTPException(status_code=404, detail=f"Product {item.product_id} not found")
        sizes = product.get("sizes", [])
        selected_size = item.size or (sizes[0].get("weight") if sizes else None)
        size_data = next((s for s in sizes if s.get("weight") == selected_size), None)
        if sizes and not size_data:
            raise HTTPException(status_code=400, detail=f"Invalid size selected for {product.get('name', item.product_id)}")
        if size_data and not size_data.get("is_available", True):
            raise HTTPException(status_code=400, detail=f"{product.get('name', item.product_id)} variation is unavailable")
        if item.quantity < 1:
            raise HTTPException(status_code=400, detail="Quantity must be at least 1")
        if size_data and int(size_data.get("stock", 0)) < item.quantity:
            raise HTTPException(status_code=400, detail=f"{product.get('name', item.product_id)} is out of stock")
        if not size_data and int(product.get("stock", 0)) < item.quantity:
            raise HTTPException(status_code=400, detail=f"{product.get('name', item.product_id)} is out of stock")

        price = float(size_data["price"] if size_data else product.get("price", 0))
        original_price = float(size_data.get("original_price", price) if size_data else product.get("original_price", price))
        discount_percent = round(((original_price - price) / original_price) * 100) if original_price > price else 0
        product_subtotal += price * item.quantity
        items_with_discount.append({
            "product_id": item.product_id,
            "product_name": product.get("name"),
            "quantity": item.quantity,
            "size": selected_size,
            "variation_type": product.get("variation_type", "weight"),
            "original_price": original_price,
            "price": price,
            "discount": discount_percent,
            "delivery_charge": 0,
        })

    # Apply the supplied coupon discount within the product subtotal.
    # Existing coupon validation remains in the coupon application flow.
    discount_amount = min(max(float(order_data.discount_amount or 0), 0.0), product_subtotal)
    amount_after_discount = round(max(0.0, product_subtotal - discount_amount), 2)
    delivery_is_free = amount_after_discount >= 2000
    delivery_charges = 0.0
    delivery_fee_status = "free" if delivery_is_free else "pending"
    total_amount = amount_after_discount  # provisional until Rapido fee is confirmed

    # Reserve stock only after all products/sizes have been validated.
    for item in order_data.items:
        product = await db.products.find_one({"id": item.product_id}, {"_id": 0})
        sizes = product.get("sizes", []) if product else []
        if sizes:
            selected_size = item.size or (sizes[0].get("weight") if sizes else None)
            for size_index, size_data in enumerate(sizes):
                if size_data.get("weight") == selected_size:
                    current_stock = int(size_data.get("stock", 0))
                    if current_stock < item.quantity:
                        raise HTTPException(status_code=400, detail=f"Product {item.product_id} is out of stock")
                    sizes[size_index]["stock"] = current_stock - item.quantity
                    await db.products.update_one(
                        {"id": item.product_id},
                        {"$set": {"sizes": sizes}},
                    )
                    break
        else:
            result = await db.products.update_one(
                {"id": item.product_id, "stock": {"$gte": item.quantity}},
                {"$inc": {"stock": -item.quantity}},
            )
            if result.modified_count == 0:
                raise HTTPException(status_code=400, detail=f"Product {item.product_id} is out of stock")

    if not delivery_is_free and order_data.payment_method != "cod":
        # Do not start a prepaid payment before the final delivery-inclusive amount exists.
        # The frontend blocks this too; this server-side check is the safety net.
        for item in order_data.items:
            product = await db.products.find_one({"id": item.product_id}, {"_id": 0})
            sizes = product.get("sizes", []) if product else []
            if sizes:
                for size_index, size_data in enumerate(sizes):
                    if size_data.get("weight") == item.size:
                        sizes[size_index]["stock"] = int(size_data.get("stock", 0)) + item.quantity
                        await db.products.update_one({"id": item.product_id}, {"$set": {"sizes": sizes}})
                        break
            else:
                await db.products.update_one({"id": item.product_id}, {"$inc": {"stock": item.quantity}})
        raise HTTPException(status_code=400, detail="For orders below ₹2,000, choose Cash on Delivery while the delivery fee is confirmed.")

    order_doc = {
        "id": order_id,
        "user_id": current_user["id"],
        "customer_name": current_user.get("name", ""),
        "customer_email": current_user.get("email", ""),
        "items": items_with_discount,
        "product_subtotal": round(product_subtotal, 2),
        "total_amount": total_amount,
        "delivery_charges": delivery_charges,
        "delivery_fee_status": delivery_fee_status,
        "delivery_fee_customer_confirmed": delivery_is_free,
        "coupon_code": order_data.coupon_code,
        "discount_amount": round(discount_amount, 2),
        "payment_method": order_data.payment_method,
        "payment_status": "cod" if delivery_is_free and order_data.payment_method == "cod" else "pending",
        "shipping_address": order_data.shipping_address,
        "status": "pending" if delivery_is_free else "delivery_fee_pending",
        "tracking_id": None,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }

    await db.orders.insert_one(order_doc)

    if order_data.coupon_id and delivery_is_free:
        await mark_coupon_used(order_data.coupon_id, current_user["id"], order_id)

    # Do not email the customer a provisional total as though it were final.
    if delivery_is_free:
        await send_order_email(
            current_user.get("email", ""), current_user.get("name", ""),
            order_id, items_with_discount, total_amount,
        )

    await send_admin_order_notification(
        order_id,
        current_user.get("name", ""),
        current_user.get("email", ""),
        order_data.shipping_address,
        items_with_discount,
        total_amount,
        order_data.payment_method,
    )

    await db.carts.update_one({"user_id": current_user["id"]}, {"$set": {"items": []}})
    return {
        "order_id": order_id,
        "message": "Order created successfully" if delivery_is_free else "Order placed. Delivery fee is pending confirmation.",
        "status": order_doc["status"],
        "delivery_fee_status": delivery_fee_status,
        "total_amount": total_amount,
    }


@api_router.get("/orders")
async def get_orders(current_user: dict = Depends(get_current_user)):
    try:
        orders = (
            await db.orders.find(
                {
                    "user_id": current_user["id"],
                    "hidden_by_user": {"$ne": True},  # ✅ hide soft deleted
                },
                {"_id": 0},
            )
            .sort("created_at", -1)
            .to_list(100)
        )
        return orders
    except Exception as e:
        raise HTTPException(500, str(e))


@api_router.get("/orders/{order_id}")
async def get_order(order_id: str, current_user: dict = Depends(get_current_user)):
    try:
        order = await db.orders.find_one(
            {"id": order_id, "user_id": current_user["id"]}, {"_id": 0}
        )
        if not order:
            raise HTTPException(status_code=404, detail="Order not found")
        return order
    except Exception as e:
        print("ERROR:", str(e))
        raise HTTPException(500, str(e))


@api_router.put("/orders/{order_id}/cancel")
async def cancel_order(order_id: str, current_user: dict = Depends(get_current_user)):
    order = await db.orders.find_one({"id": order_id, "user_id": current_user["id"]})
    if not order:
        raise HTTPException(404, "Order not found")
    if order["status"] not in ["pending", "confirmed"]:
        raise HTTPException(400, "Order cannot be cancelled")
    if order["status"] == "cancelled":
        raise HTTPException(400, "Order already cancelled")  # ✅ FIXED INDENT
    # ✅ Restore stock
    for item in order["items"]:
        product = await db.products.find_one({"id": item["product_id"]}, {"_id": 0})
        sizes = product.get("sizes", []) if product else []
        if sizes:
            for size_index, size_data in enumerate(sizes):
                if size_data.get("weight") == item.get("size"):
                    sizes[size_index]["stock"] = int(size_data.get("stock", 0)) + int(item["quantity"])
                    await db.products.update_one({"id": item["product_id"]}, {"$set": {"sizes": sizes}})
                    break
        else:
            await db.products.update_one(
                {"id": item["product_id"]}, {"$inc": {"stock": item["quantity"]}}
            )
    # ✅ Update order
    await db.orders.update_one({"id": order_id}, {"$set": {"status": "cancelled"}})
    return {"message": "Order cancelled"}


# ✅ Customer can hide their own order (soft delete)
@api_router.delete("/orders/{order_id}")
async def delete_order_user(
    order_id: str, current_user: dict = Depends(get_current_user)
):
    # ✅ Find order belonging to this user
    order = await db.orders.find_one({"id": order_id, "user_id": current_user["id"]})
    if not order:
        raise HTTPException(404, "Order not found")

    # ✅ Block only shipped orders (everything else can be deleted)
    if order["status"] == "shipped":
        raise HTTPException(400, "Cannot delete order that is currently being shipped")

    # ✅ Soft delete — hide from user
    await db.orders.update_one({"id": order_id}, {"$set": {"hidden_by_user": True}})
    return {"message": "Order removed from your list"}


# ✅ Admin can hard delete any order
@api_router.delete("/admin/orders/{order_id}/delete")
async def delete_order_admin(order_id: str, admin: dict = Depends(get_admin_user)):
    await db.orders.delete_one({"id": order_id})
    return {"message": "Order permanently deleted"}


# ============ INVOICE ROUTES ============


@api_router.get("/invoice/{order_id}")
async def download_invoice(
    order_id: str, current_user: dict = Depends(get_current_user)
):
    order = await db.orders.find_one(
        {"id": order_id, "user_id": current_user["id"]}, {"_id": 0}
    )
    if not order:
        raise HTTPException(404, "Order not found")
    file_path = generate_invoice(order)
    return FileResponse(file_path, filename=f"invoice_{order_id}.pdf")


@app.get("/api/invoice/{order_id}")
async def get_invoice(order_id: str):
    try:
        order = await db.orders.find_one({"id": order_id})
        if not order:
            raise HTTPException(404, "Order not found")
        print("ORDER DATA:", order)  # ✅ DEBUG
        file_path = generate_invoice(order)
        return FileResponse(file_path, media_type="application/pdf")
    except Exception as e:
        print("INVOICE ERROR:", str(e))  # ✅ SEE REAL ERROR
        raise HTTPException(500, str(e))


# ============ RAZORPAY ROUTES ============


@api_router.post("/razorpay/create-order")
async def create_razorpay_order(
    order: RazorpayOrder, current_user: dict = Depends(get_current_user)
):
    saved_order = await db.orders.find_one(
        {"id": order.order_id, "user_id": current_user["id"]}, {"_id": 0}
    )
    if not saved_order:
        raise HTTPException(status_code=404, detail="Order not found")
    if saved_order.get("payment_method") != "razorpay":
        raise HTTPException(status_code=400, detail="This order is not configured for online payment")
    if saved_order.get("delivery_fee_status") not in (None, "free", "confirmed"):
        raise HTTPException(status_code=400, detail="Delivery fee must be confirmed before payment")
    if saved_order.get("payment_status") == "paid":
        raise HTTPException(status_code=400, detail="This order is already paid")

    try:
        amount_paise = int(round(float(saved_order["total_amount"]) * 100))
        if amount_paise < 100:
            raise HTTPException(
                status_code=400,
                detail="Order amount must be at least 100 paise (₹1.00)",
            )
        razorpay_order = razorpay_client.order.create({
            "amount": amount_paise,
            "currency": order.currency or "INR",
            "receipt": str(order.order_id)[:40],
            "payment_capture": 1,
        })
        await db.orders.update_one(
            {"id": order.order_id, "user_id": current_user["id"]},
            {"$set": {"razorpay_order_id": razorpay_order["id"]}},
        )
        return {
            "id": razorpay_order["id"],
            "order_id": razorpay_order["id"],
            "amount": razorpay_order["amount"],
            "currency": razorpay_order["currency"],
            "key_id": os.environ["RAZORPAY_KEY_ID"],
        }
    except razorpay.errors.BadRequestError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except razorpay.errors.ServerError as e:
        raise HTTPException(status_code=500, detail=str(e))
    except HTTPException:
        raise
    except Exception as e:
        if "authentication" in str(e).lower() or "401" in str(e):
            raise HTTPException(status_code=401, detail="Razorpay authentication failed")
        raise HTTPException(status_code=500, detail=str(e))


@api_router.post("/razorpay/verify-payment")
async def verify_razorpay_payment(
    payment_data: RazorpayVerify, current_user: dict = Depends(get_current_user)
):
    if (
        not payment_data.order_id
        or not payment_data.razorpay_order_id
        or not payment_data.razorpay_payment_id
        or not payment_data.razorpay_signature
    ):
        raise HTTPException(status_code=400, detail="Missing required payment verification fields")

    try:
        order = await db.orders.find_one(
            {"id": payment_data.order_id, "user_id": current_user["id"]}, {"_id": 0}
        )
        if not order:
            raise HTTPException(status_code=404, detail="Order not found")
        if order.get("razorpay_order_id") != payment_data.razorpay_order_id:
            raise HTTPException(status_code=400, detail="Payment does not match this order")
        if order.get("delivery_fee_status") not in (None, "free", "confirmed"):
            raise HTTPException(status_code=400, detail="Delivery fee is not confirmed")

        params_dict = {
            "razorpay_order_id": payment_data.razorpay_order_id,
            "razorpay_payment_id": payment_data.razorpay_payment_id,
            "razorpay_signature": payment_data.razorpay_signature,
        }
        razorpay_client.utility.verify_payment_signature(params_dict)

        await db.orders.update_one(
            {"id": payment_data.order_id, "user_id": current_user["id"]},
            {"$set": {
                "payment_status": "paid",
                "razorpay_payment_id": payment_data.razorpay_payment_id,
                "status": "confirmed",
            }},
        )
        await send_order_email(
            order.get("customer_email", ""), order.get("customer_name", ""),
            order["id"], order.get("items", []), order["total_amount"],
        )
        return {"message": "Payment verified successfully"}
    except razorpay.errors.SignatureVerificationError:
        raise HTTPException(status_code=400, detail="Invalid payment signature")
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@api_router.post("/razorpay/webhook")
async def razorpay_webhook(request: Request):
    body = await request.body()
    signature = request.headers.get("X-Razorpay-Signature")
    try:
        razorpay_client.utility.verify_webhook_signature(
            body, signature, os.environ["RAZORPAY_WEBHOOK_SECRET"]
        )
    except:
        raise HTTPException(400, "Invalid signature")
    data = json.loads(body)
    if data["event"] == "payment.captured":
        order_id = data["payload"]["payment"]["entity"]["order_id"]
        await db.orders.update_one(
            {"razorpay_order_id": order_id}, {"$set": {"payment_status": "paid"}}
        )
    return {"status": "ok"}


# ============ ADMIN ROUTES ============


@api_router.get("/admin/check")
async def check_admin(admin: dict = Depends(get_admin_user)):
    return {"is_admin": True, "email": admin["email"]}


@api_router.post("/admin/products/upload-images")
async def upload_product_images(
    files: List[UploadFile] = File(...),
    admin: dict = Depends(get_admin_user),
):
    if not is_cloudinary_configured():
        raise HTTPException(
            status_code=500,
            detail="Cloudinary is not configured. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET.",
        )

    if not files:
        raise HTTPException(status_code=400, detail="No image files provided.")

    uploaded_images = []

    for file in files:
        ext = Path(file.filename or "").suffix.lower()
        if ext not in ALLOWED_IMAGE_EXTENSIONS:
            raise HTTPException(
                status_code=400,
                detail=f"Unsupported file format '{ext or 'unknown'}'. Allowed: JPG, JPEG, PNG, WebP.",
            )

        if file.content_type and file.content_type.lower() not in ALLOWED_IMAGE_TYPES:
            raise HTTPException(
                status_code=400,
                detail=f"Unsupported content type '{file.content_type}'. Allowed: JPG, JPEG, PNG, WebP.",
            )

        content = await file.read()
        if len(content) == 0:
            raise HTTPException(status_code=400, detail=f"File '{file.filename}' is empty.")
        if len(content) > MAX_IMAGE_SIZE_BYTES:
            raise HTTPException(
                status_code=400,
                detail=f"File '{file.filename}' exceeds the 5 MB size limit.",
            )

        try:
            result = await run_in_threadpool(
                cloudinary.uploader.upload,
                content,
                folder=CLOUDINARY_FOLDER,
                resource_type="image",
                use_filename=False,
                unique_filename=True,
                overwrite=False,
            )
        except Exception as exc:
            logging.exception("Cloudinary upload failed for %s", file.filename)
            raise HTTPException(
                status_code=502,
                detail=f"Cloudinary upload failed for '{file.filename}': {str(exc)}",
            )

        secure_url = result.get("secure_url") or result.get("url")
        pid = result.get("public_id")
        if not secure_url or not pid:
            raise HTTPException(status_code=502, detail="Cloudinary returned an incomplete upload response.")

        uploaded_images.append({"url": secure_url, "public_id": pid})

    return {
        "images": uploaded_images,
        "urls": [img["url"] for img in uploaded_images],
    }


@api_router.delete("/admin/products/delete-image")
async def delete_product_image(
    public_id: str,
    product_id: Optional[str] = None,
    admin: dict = Depends(get_admin_user),
):
    pid = (public_id or "").strip()
    if not pid or ".." in pid or not pid.startswith(f"{CLOUDINARY_FOLDER}/"):
        raise HTTPException(status_code=400, detail="Invalid Cloudinary public_id.")

    if product_id:
        product = await db.products.find_one({"id": product_id}, {"_id": 0})
        if not product:
            raise HTTPException(status_code=404, detail="Product not found.")
        owned_ids = collect_cloudinary_public_ids(product)
        if pid not in owned_ids:
            raise HTTPException(status_code=403, detail="Image does not belong to the specified product.")

    await delete_cloudinary_images([pid])
    return {"message": "Image deleted from Cloudinary."}


@api_router.get("/admin/products")
async def get_admin_products(admin: dict = Depends(get_admin_user)):
    products = await db.products.find({}, {"_id": 0}).to_list(1000)

    # Preserve the same summary fields used by the Admin Products table,
    # while returning cost_price only to authenticated admins.
    for product in products:
        hydrate_product_images(product)
        sizes = product.get("sizes") or []
        if sizes:
            selected_size = sizes[0]
            product["price"] = selected_size.get("price", product.get("price", 0))
            product["original_price"] = selected_size.get(
                "original_price", product.get("original_price", product["price"])
            )
        else:
            product["price"] = product.get("price", 0)
            product["original_price"] = product.get(
                "original_price", product["price"]
            )

    return products


@api_router.post("/admin/products")
async def create_product(
    product_data: ProductCreate, admin: dict = Depends(get_admin_user)
):
    try:
        product_doc = product_data.model_dump()
        primary_img, primary_pid, normalized_imgs = normalize_product_images(
            product_doc.get("image"),
            product_doc.get("images"),
            product_doc.get("public_id"),
        )
        product_doc["image"] = primary_img
        product_doc["public_id"] = primary_pid
        product_doc["images"] = normalized_imgs

        variation_type = product_doc.get("variation_type", "weight")
        if variation_type not in VARIATION_TYPES:
            variation_type = "weight"
        product_doc["variation_type"] = variation_type
        product_doc["customization_enabled"] = bool(product_doc.get("customization_enabled", False))

        # Only create default size rows if the admin did not submit any.
        # Preserve the actual size prices entered in Admin Products.
        if not product_doc.get("sizes"):
            product_name = product_data.name.strip().lower()
            if variation_type == "unit":
                default_sizes = DEFAULT_UNIT_SIZES
            elif variation_type == "bulk_unit":
                default_sizes = DEFAULT_BULK_SIZES
            elif variation_type == "ml":
                default_sizes = DEFAULT_ML_SIZES
            else:
                default_sizes = (
                    ["1g", "2g", "3g", "4g", "5g"]
                    if product_name == "saffron"
                    else ["100g", "200g", "300g", "250g", "500g", "1kg"]
                )
            product_doc["sizes"] = [{"weight": size, "cost_price": 0, "price": 0, "original_price": 0, "stock": 0, "is_available": True} for size in default_sizes]

        product_doc["sizes"] = [
            normalize_variation_size(size, variation_type)
            for size in product_doc.get("sizes", [])
        ]

        product_doc["sizes"] = apply_product_price_uplift(product_doc.get("sizes", []))
        product_doc = apply_product_top_level_price_uplift(product_doc)
        product_doc["id"] = f"product_{datetime.now(timezone.utc).timestamp()}"

        result = await db.products.insert_one(product_doc)
        product_doc["_id"] = str(result.inserted_id)
        return product_doc

    except HTTPException:
        raise
    except Exception:
        logging.exception("Failed to create product")
        raise HTTPException(status_code=500, detail="Failed to create product")


@api_router.put("/admin/products/{product_id}", response_model=Product)
async def update_product(
    product_id: str, product_data: ProductUpdate, admin: dict = Depends(get_admin_user)
):
    existing = await db.products.find_one({"id": product_id}, {"_id": 0})
    if not existing:
        raise HTTPException(status_code=404, detail="Product not found")

    update_data = product_data.model_dump(exclude_none=True)
    removed_public_ids = set()

    if "images" in update_data:
        old_public_ids = collect_cloudinary_public_ids(existing)
        primary_img, primary_pid, normalized_imgs = normalize_product_images(
            update_data.get("image"),
            update_data.get("images"),
            update_data.get("public_id"),
        )
        update_data["images"] = normalized_imgs
        update_data["image"] = primary_img
        update_data["public_id"] = primary_pid
        new_public_ids = {
            item["public_id"]
            for item in normalized_imgs
            if isinstance(item, dict) and item.get("public_id")
        }
        removed_public_ids = old_public_ids - new_public_ids
    elif "image" in update_data:
        existing_hydrated = hydrate_product_images(dict(existing))
        existing_imgs = existing_hydrated.get("images") or []
        new_primary = (update_data["image"] or "").strip()
        new_pid = (update_data.get("public_id") or "").strip() or None
        if new_primary:
            merged = [{"url": new_primary, "public_id": new_pid}] + [
                item for item in existing_imgs if item.get("url") != new_primary
            ]
            update_data["images"] = merged
            update_data["image"] = new_primary
            update_data["public_id"] = merged[0].get("public_id")

    # Stock-only changes do not touch prices. Recalculate only when price fields arrive.
    if "sizes" in update_data:
        variation_type = update_data.get("variation_type", existing.get("variation_type", "weight"))
        if variation_type not in VARIATION_TYPES:
            variation_type = "weight"
        update_data["variation_type"] = variation_type
        update_data["sizes"] = apply_product_price_uplift([
            normalize_variation_size(size, variation_type)
            for size in update_data["sizes"]
        ])
    elif "variation_type" in update_data:
        variation_type = update_data["variation_type"]
        if variation_type not in VARIATION_TYPES:
            variation_type = "weight"
        update_data["variation_type"] = variation_type
        existing_sizes = existing.get("sizes") or []
        if existing_sizes:
            update_data["sizes"] = apply_product_price_uplift([
                normalize_variation_size(size, variation_type)
                for size in existing_sizes
            ])

    if "base_original_price" in update_data or "original_price" in update_data:
        update_data = apply_product_top_level_price_uplift(update_data)

    await db.products.update_one({"id": product_id}, {"$set": update_data})

    if removed_public_ids:
        await delete_cloudinary_images(removed_public_ids)

    updated_product = await db.products.find_one({"id": product_id}, {"_id": 0})
    return Product(**hydrate_product_images(updated_product))


@api_router.delete("/admin/products/{product_id}")
async def delete_product(product_id: str, admin: dict = Depends(get_admin_user)):
    existing = await db.products.find_one({"id": product_id}, {"_id": 0})
    if not existing:
        raise HTTPException(status_code=404, detail="Product not found")

    public_ids = collect_cloudinary_public_ids(existing)
    result = await db.products.delete_one({"id": product_id})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Product not found")

    if public_ids:
        await delete_cloudinary_images(public_ids)

    return {"message": "Product deleted successfully"}


@api_router.put("/admin/orders/{order_id}/delivery-fee")
async def update_order_delivery_fee(
    order_id: str,
    fee_data: AdminDeliveryFeeUpdate,
    admin: dict = Depends(get_admin_user),
):
    order = await db.orders.find_one({"id": order_id}, {"_id": 0})
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    if order.get("delivery_fee_status") == "free":
        raise HTTPException(status_code=400, detail="This order qualifies for free delivery")
    if order.get("status") in ("shipped", "delivered", "cancelled"):
        raise HTTPException(status_code=400, detail="Delivery fee cannot be changed for this order")

    product_subtotal = float(order.get("product_subtotal", order.get("total_amount", 0)))
    discount_amount = float(order.get("discount_amount", 0) or 0)
    final_total = round(max(0.0, product_subtotal - discount_amount) + float(fee_data.delivery_charge), 2)
    accepted = bool(fee_data.customer_confirmed)
    update_data = {
        "delivery_charges": round(float(fee_data.delivery_charge), 2),
        "total_amount": final_total,
        "delivery_fee_status": "confirmed" if accepted else "awaiting_customer_confirmation",
        "delivery_fee_customer_confirmed": accepted,
        "delivery_fee_updated_at": datetime.now(timezone.utc).isoformat(),
    }
    if accepted:
        update_data["status"] = "pending"
        if order.get("payment_method") == "cod":
            update_data["payment_status"] = "cod"
        else:
            update_data["payment_status"] = "pending"
    else:
        update_data["status"] = "delivery_fee_pending"

    await db.orders.update_one({"id": order_id}, {"$set": update_data})
    if accepted:
        await send_order_email(
            order.get("customer_email", ""),
            order.get("customer_name", ""),
            order_id,
            order.get("items", []),
            final_total,
        )
    return {
        "message": "Final total recorded" if accepted else "Delivery fee saved; customer confirmation is still required",
        "order_id": order_id,
        "delivery_charges": update_data["delivery_charges"],
        "total_amount": final_total,
        "delivery_fee_status": update_data["delivery_fee_status"],
        "status": update_data["status"],
    }


@api_router.put("/admin/orders/{order_id}/status")
async def update_order_status(
    order_id: str, status: str, admin: dict = Depends(get_admin_user)
):
    valid_statuses = [
        "delivery_fee_pending", "pending", "confirmed", "processing",
        "shipped", "delivered", "exchange", "return", "cancelled",
    ]
    if status not in valid_statuses:
        raise HTTPException(status_code=400, detail=f"Invalid status. Must be one of: {', '.join(valid_statuses)}")

    order = await db.orders.find_one({"id": order_id}, {"_id": 0})
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")

    if status in ("confirmed", "processing", "shipped", "delivered"):
        if order.get("delivery_fee_status") not in (None, "free", "confirmed"):
            raise HTTPException(status_code=400, detail="Cannot advance this order until the delivery fee is confirmed by the customer")
    if status in ("shipped", "delivered") and order.get("payment_method") == "razorpay" and order.get("payment_status") != "paid":
        raise HTTPException(status_code=400, detail="Cannot dispatch an online-payment order until payment is verified")

    update_data = {"status": status}
    if status == "shipped" and not order.get("tracking_id"):
        update_data["tracking_id"] = f"KK{datetime.now(timezone.utc).strftime('%Y%m%d')}{order_id[-6:].upper()}"

    await db.orders.update_one({"id": order_id}, {"$set": update_data})
    return {"message": "Order status updated successfully"}


@app.delete("/api/admin/orders/{order_id}")
async def delete_order(order_id: str, admin: dict = Depends(get_admin_user)):
    await db.orders.update_one({"id": order_id}, {"$set": {"is_deleted": True}})
    return {"message": "Order deleted"}


@api_router.get("/admin/orders")
async def get_all_orders(admin: dict = Depends(get_admin_user)):
    return await db.orders.find({"is_deleted": {"$ne": True}}, {"_id": 0}).to_list(1000)


@api_router.get("/orders/track/{tracking_id}")
async def track_order(tracking_id: str):
    order = await db.orders.find_one({"tracking_id": tracking_id}, {"_id": 0})
    if not order:
        raise HTTPException(
            status_code=404, detail="Order not found with this tracking ID"
        )
    return order


@api_router.get("/admin/reviews")
async def get_all_reviews(admin: dict = Depends(get_admin_user)):
    reviews = await db.reviews.find({}, {"_id": 0}).to_list(1000)
    return reviews


@api_router.delete("/admin/reviews/{review_id}")
async def delete_review(review_id: str, admin: dict = Depends(get_admin_user)):
    result = await db.reviews.delete_one({"id": review_id})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Review not found")
    return {"message": "Review deleted successfully"}


@api_router.delete("/admin/returns/{return_id}")
async def delete_return(return_id: str, admin: dict = Depends(get_admin_user)):
    await db.returns.update_one({"id": return_id}, {"$set": {"is_deleted": True}})
    return {"message": "Return deleted successfully"}


@api_router.get("/admin/returns")
async def get_all_returns(admin: dict = Depends(get_admin_user)):
    returns = await db.returns.find(
        {"is_deleted": {"$ne": True}}, {"_id": 0}  # hide deleted
    ).to_list(1000)
    return returns


# ============ COUPON SYSTEM ROUTES ============


# ── ADMIN: Toggle entire coupon system ON/OFF ──
@api_router.post("/admin/coupon-system/toggle")
async def toggle_coupon_system(enabled: bool, admin: dict = Depends(get_admin_user)):
    await db.settings.update_one(
        {"key": "coupon_system"},
        {"$set": {"key": "coupon_system", "enabled": enabled}},
        upsert=True,
    )
    status = "enabled" if enabled else "disabled"
    return {"message": f"Coupon system {status} successfully", "enabled": enabled}


# ── PUBLIC: Check if coupon system is ON ──
@api_router.get("/coupon-system/status")
async def get_coupon_system_status():
    setting = await db.settings.find_one({"key": "coupon_system"}, {"_id": 0})
    if not setting:
        return {"enabled": False}
    return {"enabled": setting.get("enabled", False)}


# ── ADMIN: Create coupon ──
@api_router.post("/admin/coupons")
async def create_coupon(coupon: CouponCreate, admin: dict = Depends(get_admin_user)):
    # Check duplicate code
    existing = await db.coupons.find_one({"code": coupon.code.upper()})
    if existing:
        raise HTTPException(400, "Coupon code already exists")

    # Validate discount
    if coupon.discount_type == "percent" and not coupon.discount_percent:
        raise HTTPException(400, "Discount percent required for percent type")
    if coupon.discount_type == "fixed" and not coupon.discount_amount:
        raise HTTPException(400, "Discount amount required for fixed type")

    coupon_doc = {
        "id": f"coupon_{datetime.now(timezone.utc).timestamp()}",
        "code": coupon.code.upper().strip(),
        "discount_percent": coupon.discount_percent,
        "discount_amount": coupon.discount_amount,
        "discount_type": coupon.discount_type,
        "min_order": coupon.min_order,
        "max_uses": coupon.max_uses,
        "uses": 0,
        "expiry": coupon.expiry,
        "description": coupon.description,
        "is_active": coupon.is_active,
        "is_welcome": coupon.is_welcome,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "created_by": admin["email"],
    }

    await db.coupons.insert_one(coupon_doc)
    return {"message": "Coupon created successfully", "code": coupon.code.upper()}


# ── ADMIN: Get all coupons ──
@api_router.get("/admin/coupons")
async def get_all_coupons(admin: dict = Depends(get_admin_user)):
    coupons = await db.coupons.find({}, {"_id": 0}).to_list(1000)
    return coupons


# ── ADMIN: Update coupon ──
@api_router.put("/admin/coupons/{coupon_id}")
async def update_coupon(
    coupon_id: str, coupon_data: CouponUpdate, admin: dict = Depends(get_admin_user)
):
    update_data = coupon_data.model_dump(exclude_none=True)
    if not update_data:
        raise HTTPException(400, "No data to update")

    result = await db.coupons.update_one({"id": coupon_id}, {"$set": update_data})
    if result.matched_count == 0:
        raise HTTPException(404, "Coupon not found")

    return {"message": "Coupon updated successfully"}


# ── ADMIN: Delete coupon ──
@api_router.delete("/admin/coupons/{coupon_id}")
async def delete_coupon(coupon_id: str, admin: dict = Depends(get_admin_user)):
    result = await db.coupons.delete_one({"id": coupon_id})
    if result.deleted_count == 0:
        raise HTTPException(404, "Coupon not found")
    return {"message": "Coupon deleted successfully"}


# ── ADMIN: Toggle single coupon ON/OFF ──
@api_router.patch("/admin/coupons/{coupon_id}/toggle")
async def toggle_coupon(coupon_id: str, admin: dict = Depends(get_admin_user)):
    coupon = await db.coupons.find_one({"id": coupon_id})
    if not coupon:
        raise HTTPException(404, "Coupon not found")

    new_status = not coupon.get("is_active", True)
    await db.coupons.update_one({"id": coupon_id}, {"$set": {"is_active": new_status}})
    status = "activated" if new_status else "deactivated"
    return {"message": f"Coupon {status}", "is_active": new_status}


# ── USER: Apply coupon ──
@api_router.post("/apply-coupon")
async def apply_coupon(
    data: ApplyCoupon, current_user: dict = Depends(get_current_user)
):
    # Check if coupon system is enabled
    setting = await db.settings.find_one({"key": "coupon_system"})
    if not setting or not setting.get("enabled", False):
        raise HTTPException(400, "Coupon system is currently not available")

    # Find coupon
    coupon = await db.coupons.find_one(
        {"code": data.code.upper().strip(), "is_active": True}
    )

    if not coupon:
        raise HTTPException(400, "Invalid or expired coupon code")

    # Check expiry
    if coupon.get("expiry"):
        expiry_date = datetime.fromisoformat(coupon["expiry"])
        if datetime.now(timezone.utc) > expiry_date.replace(tzinfo=timezone.utc):
            raise HTTPException(400, "Coupon has expired")

    # Check max uses
    if coupon.get("uses", 0) >= coupon.get("max_uses", 0):
        raise HTTPException(400, "Coupon usage limit reached")

    # Check min order
    if data.order_amount < coupon.get("min_order", 0):
        raise HTTPException(
            400, f"Minimum order amount ₹{coupon['min_order']} required for this coupon"
        )

    # Check if welcome coupon — only for new users
    if coupon.get("is_welcome"):
        user_orders = await db.orders.count_documents({"user_id": current_user["id"]})
        if user_orders > 0:
            raise HTTPException(400, "This coupon is only valid for first-time orders")

    # Check if user already used this coupon
    already_used = await db.coupon_usage.find_one(
        {"coupon_id": coupon["id"], "user_id": current_user["id"]}
    )
    if already_used:
        raise HTTPException(400, "You have already used this coupon")

    # Calculate discount
    if coupon["discount_type"] == "percent":
        discount_amount = (data.order_amount * coupon["discount_percent"]) / 100
    else:
        discount_amount = coupon.get("discount_amount", 0)
        # Discount can't exceed order amount
        discount_amount = min(discount_amount, data.order_amount)

    final_amount = data.order_amount - discount_amount

    return {
        "valid": True,
        "coupon_id": coupon["id"],
        "code": coupon["code"],
        "discount_type": coupon["discount_type"],
        "discount_percent": coupon.get("discount_percent"),
        "discount_amount": round(discount_amount, 2),
        "final_amount": round(final_amount, 2),
        "description": coupon.get("description", ""),
        "message": f"Coupon applied! You save ₹{round(discount_amount, 2)}",
    }


# ── INTERNAL: Mark coupon as used (called inside create_order) ──
async def mark_coupon_used(coupon_id: str, user_id: str, order_id: str):
    try:
        # Increment uses count
        await db.coupons.update_one({"id": coupon_id}, {"$inc": {"uses": 1}})
        # Record usage
        await db.coupon_usage.insert_one(
            {
                "coupon_id": coupon_id,
                "user_id": user_id,
                "order_id": order_id,
                "used_at": datetime.now(timezone.utc).isoformat(),
            }
        )
    except Exception as e:
        logging.error(f"❌ COUPON USAGE ERROR: {str(e)}")


# ── USER: Get welcome coupon (shown after registration) ──
@api_router.get("/welcome-coupon")
async def get_welcome_coupon(current_user: dict = Depends(get_current_user)):
    # Check if coupon system enabled
    setting = await db.settings.find_one({"key": "coupon_system"})
    if not setting or not setting.get("enabled", False):
        return {"available": False}

    # Check if user has orders (only for new users)
    user_orders = await db.orders.count_documents({"user_id": current_user["id"]})
    if user_orders > 0:
        return {"available": False, "reason": "Already ordered"}

    # Find active welcome coupon
    welcome_coupon = await db.coupons.find_one({"is_welcome": True, "is_active": True})

    if not welcome_coupon:
        return {"available": False}

    # Check if user already used it
    already_used = await db.coupon_usage.find_one(
        {"coupon_id": welcome_coupon["id"], "user_id": current_user["id"]}
    )
    if already_used:
        return {"available": False, "reason": "Already used"}

    return {
        "available": True,
        "code": welcome_coupon["code"],
        "discount_type": welcome_coupon["discount_type"],
        "discount_percent": welcome_coupon.get("discount_percent"),
        "discount_amount": welcome_coupon.get("discount_amount"),
        "min_order": welcome_coupon.get("min_order", 0),
        "description": welcome_coupon.get("description", "Welcome offer!"),
        "message": f"🎉 Welcome! Use code {welcome_coupon['code']} for your first order!",
    }


# ── PUBLIC: Get all active coupons to display to users ──
@api_router.get("/coupons/active")
async def get_active_coupons():
    setting = await db.settings.find_one({"key": "coupon_system"})
    if not setting or not setting.get("enabled", False):
        return []

    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")

    coupons = await db.coupons.find(
        {
            "is_active": True,
            "$or": [
                {"expiry": None},  # ✅ no expiry = never expires
                {"expiry": ""},  # ✅ empty string = never expires
                {"expiry": {"$gt": today}},  # ✅ expiry date is in the future
            ],
        },
        {
            "_id": 0,
            "code": 1,
            "discount_type": 1,
            "discount_percent": 1,
            "discount_amount": 1,
            "min_order": 1,
            "description": 1,
            "is_welcome": 1,
            "expiry": 1,
        },
    ).to_list(50)
    return coupons


# ============ RETURN/EXCHANGE ROUTES ============


@api_router.post("/returns")
async def create_return_request(
    return_data: CreateReturnRequest, current_user: dict = Depends(get_current_user)
):
    # Verify order exists and belongs to user
    order = await db.orders.find_one(
        {"id": return_data.order_id, "user_id": current_user["id"]}, {"_id": 0}
    )
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")

    # Check if order is delivered (can only return/exchange delivered orders)
    if order["status"] != "delivered":
        raise HTTPException(
            status_code=400, detail="Can only return/exchange delivered orders"
        )

    # Check if return already exists for this order
    existing_return = await db.returns.find_one({"order_id": return_data.order_id})
    if existing_return:
        raise HTTPException(
            status_code=400,
            detail="Return/Exchange request already exists for this order",
        )

    return_id = f"return_{datetime.now(timezone.utc).timestamp()}"

    return_doc = {
        "id": return_id,
        "order_id": return_data.order_id,
        "user_id": current_user["id"],
        "customer_name": current_user.get("name", ""),
        "customer_email": current_user.get("email", ""),
        "items": [item.model_dump() for item in return_data.items],
        "reason": return_data.reason,
        "request_type": return_data.request_type,
        "status": "pending",
        "images": return_data.images or [],
        "admin_notes": None,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }

    await db.returns.insert_one(return_doc)
    return {
        "return_id": return_id,
        "message": f"{return_data.request_type.title()} request submitted successfully",
    }


@api_router.get("/returns")
async def get_user_returns(current_user: dict = Depends(get_current_user)):
    returns = (
        await db.returns.find({"user_id": current_user["id"]}, {"_id": 0})
        .sort("created_at", -1)
        .to_list(100)
    )
    return returns


@api_router.get("/returns/{return_id}", response_model=ReturnRequest)
async def get_return_detail(
    return_id: str, current_user: dict = Depends(get_current_user)
):
    return_req = await db.returns.find_one(
        {"id": return_id, "user_id": current_user["id"]}, {"_id": 0}
    )
    if not return_req:
        raise HTTPException(status_code=404, detail="Return request not found")
    return return_req


@api_router.delete("/returns/{return_id}")
async def delete_return(return_id: str, admin: dict = Depends(get_admin_user)):
    result = await db.returns.delete_one({"id": return_id})

    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Return request not found")

    return {"message": "Return deleted successfully"}


# ============ ADMIN RETURN ROUTES ============


@api_router.get("/admin/returns")
async def get_all_returns(admin: dict = Depends(get_admin_user)):
    returns = await db.returns.find({}, {"_id": 0}).sort("created_at", -1).to_list(1000)
    return returns


@api_router.put("/admin/returns/{return_id}/status")
async def update_return_status(
    return_id: str,
    status: str,
    admin_notes: Optional[str] = None,
    admin: dict = Depends(get_admin_user),
):
    valid_statuses = ["pending", "approved", "rejected", "completed"]
    if status not in valid_statuses:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid status. Must be one of: {', '.join(valid_statuses)}",
        )

    update_data = {"status": status}
    if admin_notes:
        update_data["admin_notes"] = admin_notes

    result = await db.returns.update_one({"id": return_id}, {"$set": update_data})

    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Return request not found")

    return {"message": "Return status updated successfully"}


# Include router
app.include_router(api_router)
# app.add_middleware(
#    CORSMiddleware,
#    allow_credentials=True,
#    allow_origins=[
#        "http://localhost:3000",
#        "https://khajurkart1-ho0847ugh-khajurkart.vercel.app",
#        "https://khajurkart1.vercel.app",
#        "https://khajurkart.com",
#        "https://www.khajurkart.com",
#        "https://khajurkart1.onrender.com",
#    ],
#    allow_methods=["*"],
#    allow_headers=["*"],
# )
logging.basicConfig(
    level=logging.INFO, format="%(asctime)s - %(name)s - %(levelname)s - %(message)s"
)


@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
