import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { useAuth } from '../context/AuthContext';
import {
    Plus, Edit, Trash2, ChevronLeft, ToggleLeft, ToggleRight,
    Loader2, X, Package, Search, ImageOff, List, LayoutGrid,
    RefreshCw, Tag, IndianRupee, Truck, Star, AlertTriangle,
    Upload, GripVertical, ArrowLeft, ArrowRight, Link2, Images
} from 'lucide-react';
import { toast } from 'sonner';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const API = `${BACKEND_URL}/api`;

const PRICE_UPLIFT_RATE = 0.0236;

const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const ALLOWED_IMAGE_EXT_RE = /\.(jpe?g|png|webp)$/i;
const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

// Profit markup intentionally disabled.
const VARIATION_TYPES = [
    { label: 'Weight (g/kg)', value: 'weight' },
    { label: 'Unit', value: 'unit' },
    { label: 'Bulk Units', value: 'bulk_unit' },
    { label: 'Millilitres (ML)', value: 'ml' },
];

const DEFAULT_VARIATIONS = {
    weight: ['100g', '200g', '300g', '250g', '500g', '1kg'],
    unit: ['1 Unit', '2 Units', '3 Units', '5 Units', '10 Units'],
    bulk_unit: ['50 Units', '100 Units', '150 Units', '200 Units', '250 Units', '500 Units', '1000 Units'],
    ml: ['50 ML', '100 ML', '150 ML', '200 ML', '250 ML', '300 ML', '400 ML', '500 ML', '750 ML', '1000 ML'],
};

const parseVariationValue = (weight) => {
    const match = String(weight || '').replace(',', '').match(/\d+(?:\.\d+)?/);
    return match ? Number(match[0]) : 0;
};

const getVariationUnit = (variationType) =>
    variationType === 'ml' ? 'ml' : variationType === 'unit' || variationType === 'bulk_unit' ? 'unit' : 'weight';

const EMPTY_SIZE = { weight: '', cost_price: '', original_price: '', stock: 0, is_available: true, value: 0, unit: 'weight' };

const INITIAL_FORM = {
    name: '',
    description: '',
    sizes: [{ ...EMPTY_SIZE }],
    original_price: '',
    category: '',
    image: '',
    images: [],
    stock: '',
    featured: false,
    delivery_charge: '',
    variation_type: 'weight',
    customization_enabled: false,
};

// ─── Helpers ───────────────────────────────────────────────────────────────────

const getImageUrl = (item) => {
    if (!item) return '';
    if (typeof item === 'string') return item.trim();
    if (typeof item === 'object' && typeof item.url === 'string') return item.url.trim();
    return '';
};

const normalizeImagesList = (primaryImage, imagesArray, primaryPublicId = null) => {
    const indexByUrl = new Map();
    const cleaned = [];

    for (const item of (Array.isArray(imagesArray) ? imagesArray : [])) {
        const url = getImageUrl(item);
        const public_id =
            item && typeof item === 'object' && typeof item.public_id === 'string' && item.public_id.trim()
                ? item.public_id.trim()
                : null;
        if (!url) continue;

        if (indexByUrl.has(url)) {
            const existingIdx = indexByUrl.get(url);
            if (public_id && !cleaned[existingIdx].public_id) {
                cleaned[existingIdx] = { url, public_id };
            }
        } else {
            indexByUrl.set(url, cleaned.length);
            cleaned.push({ url, public_id });
        }
    }

    const primary = typeof primaryImage === 'string' ? primaryImage.trim() : '';
    const primaryPid =
        typeof primaryPublicId === 'string' && primaryPublicId.trim()
            ? primaryPublicId.trim()
            : null;

    if (primary) {
        if (!indexByUrl.has(primary)) {
            cleaned.unshift({ url: primary, public_id: primaryPid });
        } else if (cleaned[0]?.url !== primary) {
            const idx = cleaned.findIndex((i) => i.url === primary);
            const [existing] = cleaned.splice(idx, 1);
            cleaned.unshift({
                url: primary,
                public_id: existing.public_id || primaryPid,
            });
        }
    }

    return cleaned;
};

const capitalizeWords = (value) =>
    value.replace(/\b\w/g, (char) => char.toUpperCase());

const roundKhajurKartPrice = (value) => {
    const amount = Math.max(0, Number(value) || 0);
    const wholeRupees = Math.floor(amount);
    const decimalPart = amount - wholeRupees;
    const lowerTen = Math.floor(wholeRupees / 10) * 10;
    const rounded = decimalPart < 0.5 ? lowerTen : lowerTen + 9;
    return rounded === 130 ? 129 : rounded;
};

const previewFinalSellingPrice = (value) => {
    if (value === '' || value === null || value === undefined) return '';
    const costPrice = Number(value);
    if (!Number.isFinite(costPrice) || costPrice < 0) return '';
    const afterProfit = costPrice;
    const razorpayAdjustment = Math.round((afterProfit * PRICE_UPLIFT_RATE + Number.EPSILON) * 100) / 100;
    const beforeRounding = Math.round((afterProfit + razorpayAdjustment + Number.EPSILON) * 100) / 100;
    return String(roundKhajurKartPrice(beforeRounding));
};

const buildProductPayload = (formData) => {
    const cleanedImages = normalizeImagesList(
        null,
        formData.images?.length ? formData.images : [formData.image]
    );
    return {
        ...formData,
        image: cleanedImages[0]?.url || '',
        public_id: cleanedImages[0]?.public_id || null,
        images: cleanedImages,
        sizes: formData.sizes.map((size) => {
            const costPrice = Number.parseFloat(size.cost_price);
            const originalPrice =
                size.original_price !== '' && size.original_price !== null && size.original_price !== undefined
                    ? Number.parseFloat(size.original_price)
                    : null;
            return {
                weight: size.weight,
                value: parseVariationValue(size.weight),
                unit: getVariationUnit(formData.variation_type),
                cost_price: costPrice,
                base_original_price: originalPrice,
                original_price: originalPrice,
                stock: Number.parseInt(size.stock, 10) || 0,
                is_available: size.is_available !== false,
            };
        }),
        base_original_price:
            formData.original_price !== '' && formData.original_price !== null && formData.original_price !== undefined
                ? Number.parseFloat(formData.original_price)
                : null,
        original_price:
            formData.original_price !== '' && formData.original_price !== null && formData.original_price !== undefined
                ? Number.parseFloat(formData.original_price)
                : null,
        stock: Number.parseInt(formData.stock, 10),
        delivery_charge: Number.parseFloat(formData.delivery_charge || 0),
    };
};

const productToForm = (product) => {
    const orderedImages = normalizeImagesList(product.image, product.images, product.public_id);
    return {
        name: product.name || '',
        description: product.description || '',
        sizes: product.sizes?.length
            ? product.sizes.map((size) => ({
                weight: size.weight || '',
                cost_price: size.cost_price ?? '',
                original_price: size.base_original_price ?? size.original_price ?? '',
                stock: size.stock ?? 0,
                is_available: size.is_available !== false,
                value: size.value ?? parseVariationValue(size.weight),
                unit: size.unit || getVariationUnit(product.variation_type || 'weight'),
            }))
            : [{ ...EMPTY_SIZE }],
        original_price: product.base_original_price ?? product.original_price ?? '',
        category: product.category || '',
        image: orderedImages[0]?.url || '',
        images: orderedImages,
        stock: product.stock ?? 0,
        featured: Boolean(product.featured),
        delivery_charge: product.delivery_charge ?? '',
        variation_type: product.variation_type || 'weight',
        customization_enabled: Boolean(product.customization_enabled),
    };
};

// ─── Form Field Wrapper ────────────────────────────────────────────────────────

const FormField = ({ label, required, hint, children }) => (
    <div className="flex flex-col gap-1.5">
        <label className="text-xs font-bold text-khajur-dark/60 uppercase tracking-wide">
            {label}
            {required && <span className="text-red-500 ml-0.5">*</span>}
        </label>
        {children}
        {hint && <p className="text-xs text-khajur-dark/40 italic">{hint}</p>}
    </div>
);

const inputCls = `
    w-full border border-khajur-border bg-white px-3.5 py-2.5 text-sm text-khajur-primary
    placeholder:text-khajur-dark/30 focus:outline-none focus:ring-2 focus:ring-khajur-gold
    transition-all
`;

// ─── Size Row ──────────────────────────────────────────────────────────────────

const SizeRow = ({ item, index, onChange, onRemove, canRemove }) => {
    const adjustedPrice = previewFinalSellingPrice(item.cost_price);

    return (
        <div
            className="bg-khajur-cream/50 border border-khajur-border/60 p-3 space-y-3"
            style={{ borderRadius: '10px' }}
        >
            <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
                {/* Weight */}
                <div>
                    <label className="block text-[10px] uppercase tracking-wide text-khajur-dark/40 font-semibold mb-1">Variation</label>
                    <input
                        type="text"
                        required
                        placeholder="e.g. 250g"
                        value={item.weight}
                        onChange={(e) => onChange(index, 'weight', e.target.value)}
                        className={inputCls}
                        style={{ borderRadius: '8px' }}
                    />
                </div>

                {/* Cost Price */}
                <div>
                    <label className="block text-[10px] uppercase tracking-wide text-khajur-dark/40 font-semibold mb-1">Cost Price (₹)</label>
                    <input
                        type="number"
                        required
                        min="0"
                        step="0.01"
                        placeholder="0.00"
                        value={item.cost_price}
                        onChange={(e) => onChange(index, 'cost_price', e.target.value)}
                        className={inputCls}
                        style={{ borderRadius: '8px' }}
                    />
                    {adjustedPrice !== '' && (
                        <p className="mt-1 text-[11px] text-green-700 font-medium">
                            → Final selling price: ₹{adjustedPrice} (after 2.36% Razorpay + rounding)
                        </p>
                    )}
                </div>

                {/* Original Price */}
                <div>
                    <label className="block text-[10px] uppercase tracking-wide text-khajur-dark/40 font-semibold mb-1">Original Price (₹)</label>
                    <div className="flex gap-2">
                        <input
                            type="number"
                            min="0"
                            step="0.01"
                            placeholder="0.00"
                            value={item.original_price}
                            onChange={(e) => onChange(index, 'original_price', e.target.value)}
                            className={`${inputCls} flex-1 min-w-0`}
                            style={{ borderRadius: '8px' }}
                        />
                        {canRemove && (
                            <button
                                type="button"
                                onClick={() => onRemove(index)}
                                className="flex items-center justify-center w-10 h-10 bg-red-50 border border-red-200 text-red-500 hover:bg-red-100 transition-colors flex-shrink-0"
                                style={{ borderRadius: '8px' }}
                                aria-label="Remove size"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        )}
                    </div>
                </div>

                {/* Variation stock */}
                <div>
                    <label className="block text-[10px] uppercase tracking-wide text-khajur-dark/40 font-semibold mb-1">Stock</label>
                    <input
                        type="number"
                        required
                        min="0"
                        step="1"
                        value={item.stock ?? 0}
                        onChange={(e) => onChange(index, 'stock', e.target.value)}
                        className={inputCls}
                        style={{ borderRadius: '8px' }}
                    />
                </div>

                {/* Individual availability */}
                <div className="flex flex-col justify-end">
                    <label className="block text-[10px] uppercase tracking-wide text-khajur-dark/40 font-semibold mb-1">Available</label>
                    <button
                        type="button"
                        onClick={() => onChange(index, 'is_available', item.is_available === false)}
                        className={`h-10 border px-3 text-xs font-bold ${item.is_available !== false ? 'bg-green-50 border-green-200 text-green-700' : 'bg-red-50 border-red-200 text-red-600'}`}
                        style={{ borderRadius: '8px' }}
                    >
                        {item.is_available !== false ? 'Enabled' : 'Disabled'}
                    </button>
                </div>
            </div>
        </div>
    );
};

// ─── Multi-Image Manager (Cloudinary Upload, URL, Drag & Drop, Primary) ────────

const ProductImagesManager = ({ images, onChangeImages, token, savedPublicIds }) => {
    const fileInputRef = useRef(null);
    const [urlInput, setUrlInput] = useState('');
    const [uploading, setUploading] = useState(false);
    const [uploadProgress, setUploadProgress] = useState(0);
    const [dragIndex, setDragIndex] = useState(null);
    const [dragOverIndex, setDragOverIndex] = useState(null);

    const handleFilesSelected = async (fileList) => {
        const files = Array.from(fileList || []);
        if (!files.length) return;

        const validFiles = [];
        for (const file of files) {
            const validType = ALLOWED_IMAGE_TYPES.includes(file.type) || ALLOWED_IMAGE_EXT_RE.test(file.name);
            if (!validType) {
                toast.error(`"${file.name}" is not a supported format (JPG, JPEG, PNG, WebP).`);
                continue;
            }
            if (file.size > MAX_IMAGE_SIZE_BYTES) {
                toast.error(`"${file.name}" exceeds the 5 MB file size limit.`);
                continue;
            }
            validFiles.push(file);
        }

        if (!validFiles.length) return;

        const payload = new FormData();
        validFiles.forEach((file) => payload.append('files', file));

        setUploading(true);
        setUploadProgress(0);
        try {
            const { data } = await axios.post(`${API}/admin/products/upload-images`, payload, {
                headers: {
                    Authorization: `Bearer ${token}`,
                    'Content-Type': 'multipart/form-data',
                },
                onUploadProgress: (progressEvent) => {
                    if (progressEvent.total) {
                        const pct = Math.round((progressEvent.loaded * 100) / progressEvent.total);
                        setUploadProgress(pct);
                    }
                },
            });

            const uploadedImages = Array.isArray(data?.images) ? data.images : [];
            if (uploadedImages.length) {
                const merged = normalizeImagesList(null, [...images, ...uploadedImages]);
                onChangeImages(merged);
                toast.success(`${uploadedImages.length} image${uploadedImages.length > 1 ? 's' : ''} uploaded to Cloudinary.`);
            }
        } catch (error) {
            console.error('Cloudinary upload failed:', error);
            toast.error(error.response?.data?.detail || 'Failed to upload images. Please try again.');
        } finally {
            setUploading(false);
            setUploadProgress(0);
            if (fileInputRef.current) fileInputRef.current.value = '';
        }
    };

    const handleAddUrl = () => {
        const trimmed = urlInput.trim();
        if (!trimmed) return;
        if (!/^https?:\/\//i.test(trimmed) && !trimmed.startsWith('/')) {
            toast.error('Enter a valid image URL starting with https:// or http://');
            return;
        }
        if (images.some((item) => getImageUrl(item) === trimmed)) {
            toast.info('This image is already in the gallery.');
            setUrlInput('');
            return;
        }
        onChangeImages([...images, { url: trimmed, public_id: null }]);
        setUrlInput('');
    };

    const setAsPrimary = (index) => {
        if (index === 0) return;
        const next = [...images];
        const [selected] = next.splice(index, 1);
        next.unshift(selected);
        onChangeImages(next);
        toast.success('Primary product image updated.');
    };

    const removeImage = async (index) => {
        const target = images[index];
        const next = images.filter((_, i) => i !== index);
        onChangeImages(next);

        const pid = target && typeof target === 'object' ? target.public_id : null;
        if (pid && !savedPublicIds.has(pid)) {
            try {
                await axios.delete(`${API}/admin/products/delete-image`, {
                    params: { public_id: pid },
                    headers: { Authorization: `Bearer ${token}` },
                });
            } catch {
                // non-fatal cleanup
            }
        }
    };

    const moveImage = (index, direction) => {
        const target = index + direction;
        if (target < 0 || target >= images.length) return;
        const next = [...images];
        const [moved] = next.splice(index, 1);
        next.splice(target, 0, moved);
        onChangeImages(next);
    };

    const handleDragStart = (index) => setDragIndex(index);
    const handleDragOver = (e, index) => {
        e.preventDefault();
        if (dragOverIndex !== index) setDragOverIndex(index);
    };
    const handleDrop = (dropIndex) => {
        if (dragIndex === null || dragIndex === dropIndex) {
            setDragIndex(null);
            setDragOverIndex(null);
            return;
        }
        const next = [...images];
        const [moved] = next.splice(dragIndex, 1);
        next.splice(dropIndex, 0, moved);
        onChangeImages(next);
        setDragIndex(null);
        setDragOverIndex(null);
    };
    const handleDragEnd = () => {
        setDragIndex(null);
        setDragOverIndex(null);
    };

    return (
        <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
                <div>
                    <p className="text-xs font-bold text-khajur-dark/60 uppercase tracking-wide">
                        Product Images <span className="text-red-500">*</span>
                    </p>
                    <p className="text-xs text-khajur-dark/45">
                        Upload photos to Cloudinary or paste URLs. Drag to reorder — the first image is Primary.
                    </p>
                </div>
                {images.length > 0 && (
                    <span
                        className="inline-flex items-center gap-1 px-2.5 py-1 bg-khajur-cream border border-khajur-border text-xs font-bold text-khajur-primary flex-shrink-0"
                        style={{ borderRadius: '999px' }}
                    >
                        <Images className="w-3.5 h-3.5 text-khajur-gold" />
                        {images.length}
                    </span>
                )}
            </div>

            {/* Upload Button + Add by URL */}
            <div className="flex flex-col sm:flex-row gap-2">
                <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => handleFilesSelected(e.target.files)}
                    className="hidden"
                    data-testid="product-images-file-input"
                />
                <button
                    type="button"
                    disabled={uploading}
                    onClick={() => fileInputRef.current?.click()}
                    className="flex items-center justify-center gap-2 px-4 py-2.5 bg-khajur-gold text-khajur-primary hover:bg-khajur-gold/90 text-xs font-bold uppercase tracking-wide transition-colors disabled:opacity-50 flex-shrink-0"
                    style={{ borderRadius: '10px' }}
                    data-testid="upload-images-button"
                >
                    {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                    {uploading ? `Uploading ${uploadProgress}%` : 'Upload Images'}
                </button>

                <div className="flex gap-2 flex-1">
                    <div className="relative flex-1">
                        <Link2 className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-khajur-dark/30 pointer-events-none" />
                        <input
                            type="url"
                            value={urlInput}
                            onChange={(e) => setUrlInput(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                    e.preventDefault();
                                    handleAddUrl();
                                }
                            }}
                            placeholder="Or paste an image URL (https://…)"
                            className={`${inputCls} pl-9`}
                            style={{ borderRadius: '10px' }}
                            data-testid="product-image-input"
                        />
                    </div>
                    <button
                        type="button"
                        onClick={handleAddUrl}
                        className="px-4 py-2.5 bg-khajur-primary text-white text-xs font-bold uppercase tracking-wide hover:bg-khajur-primary/90 transition-colors flex-shrink-0"
                        style={{ borderRadius: '10px' }}
                        data-testid="add-image-url-button"
                    >
                        Add URL
                    </button>
                </div>
            </div>

            {/* Upload Progress Bar */}
            {uploading && (
                <div className="bg-khajur-cream border border-khajur-border p-2.5 space-y-1.5" style={{ borderRadius: '10px' }}>
                    <div className="flex items-center justify-between text-xs font-semibold text-khajur-primary">
                        <span>Uploading to Cloudinary…</span>
                        <span>{uploadProgress}%</span>
                    </div>
                    <div className="w-full bg-white border border-khajur-border h-2 rounded-full overflow-hidden">
                        <div
                            className="h-full bg-khajur-gold transition-all duration-200"
                            style={{ width: `${uploadProgress}%` }}
                        />
                    </div>
                </div>
            )}

            {/* Preview Gallery */}
            {images.length > 0 && (
                <div
                    className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 pt-1"
                    data-testid="product-images-preview-grid"
                >
                    {images.map((item, index) => {
                        const url = getImageUrl(item);
                        const isPrimary = index === 0;
                        const isDropTarget = dragOverIndex === index && dragIndex !== index;

                        return (
                            <div
                                key={`${url}-${index}`}
                                draggable
                                onDragStart={() => handleDragStart(index)}
                                onDragOver={(e) => handleDragOver(e, index)}
                                onDrop={() => handleDrop(index)}
                                onDragEnd={handleDragEnd}
                                className={`group relative border bg-white overflow-hidden transition-all cursor-grab active:cursor-grabbing ${isPrimary
                                        ? 'border-khajur-gold ring-2 ring-khajur-gold/30'
                                        : isDropTarget
                                            ? 'border-khajur-primary border-dashed scale-[1.02]'
                                            : 'border-khajur-border hover:border-khajur-gold/60'
                                    }`}
                                style={{ borderRadius: '12px' }}
                                data-testid={`preview-image-${index}`}
                            >
                                {/* Thumbnail */}
                                <div className="aspect-square bg-khajur-cream/50 overflow-hidden relative">
                                    <img
                                        src={url}
                                        alt={`Product ${index + 1}`}
                                        className="w-full h-full object-cover"
                                        onError={(e) => { e.currentTarget.style.opacity = '0.25'; }}
                                    />

                                    {/* Drag handle badge */}
                                    <div
                                        className="absolute top-1.5 left-1.5 bg-black/50 text-white p-1 backdrop-blur-sm"
                                        style={{ borderRadius: '6px' }}
                                        title="Drag to reorder"
                                    >
                                        <GripVertical className="w-3.5 h-3.5" />
                                    </div>

                                    {/* Remove button */}
                                    <button
                                        type="button"
                                        onClick={() => removeImage(index)}
                                        className="absolute top-1.5 right-1.5 w-6 h-6 bg-red-500 text-white hover:bg-red-600 flex items-center justify-center shadow-sm transition-colors"
                                        style={{ borderRadius: '999px' }}
                                        aria-label={`Remove image ${index + 1}`}
                                        data-testid={`remove-image-${index}`}
                                    >
                                        <X className="w-3.5 h-3.5" />
                                    </button>

                                    {/* Primary badge */}
                                    {isPrimary && (
                                        <span
                                            className="absolute bottom-1.5 left-1.5 inline-flex items-center gap-1 px-2 py-0.5 bg-khajur-gold text-khajur-primary text-[10px] font-bold uppercase tracking-wide shadow-sm"
                                            style={{ borderRadius: '999px' }}
                                        >
                                            <Star className="w-2.5 h-2.5 fill-khajur-primary" />
                                            Primary
                                        </span>
                                    )}
                                </div>

                                {/* Card Footer Controls */}
                                <div className="p-2 flex items-center justify-between gap-1 bg-white border-t border-khajur-border/50">
                                    {!isPrimary ? (
                                        <button
                                            type="button"
                                            onClick={() => setAsPrimary(index)}
                                            className="text-[10px] font-bold text-khajur-primary hover:text-khajur-gold transition-colors truncate"
                                            data-testid={`set-primary-${index}`}
                                        >
                                            Set Primary
                                        </button>
                                    ) : (
                                        <span className="text-[10px] font-bold text-khajur-gold uppercase">
                                            Main Photo
                                        </span>
                                    )}

                                    <div className="flex items-center gap-1">
                                        <button
                                            type="button"
                                            onClick={() => moveImage(index, -1)}
                                            disabled={index === 0}
                                            className="p-1 text-khajur-dark/50 hover:text-khajur-primary disabled:opacity-25"
                                            aria-label="Move left"
                                        >
                                            <ArrowLeft className="w-3 h-3" />
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => moveImage(index, 1)}
                                            disabled={index === images.length - 1}
                                            className="p-1 text-khajur-dark/50 hover:text-khajur-primary disabled:opacity-25"
                                            aria-label="Move right"
                                        >
                                            <ArrowRight className="w-3 h-3" />
                                        </button>
                                    </div>
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
};

// ─── Product Add/Edit Modal ────────────────────────────────────────────────────

const ProductModal = ({ editingProduct, formData, setFormData, categories, onSubmit, onClose, saving, token }) => {
    const updateField = (field, value) => setFormData((prev) => ({ ...prev, [field]: value }));

    const updateSize = (index, field, value) => {
        const newSizes = formData.sizes.map((size, i) => i === index ? { ...size, [field]: value } : size);
        updateField('sizes', newSizes);
    };

    const removeSize = (index) => updateField('sizes', formData.sizes.filter((_, i) => i !== index));
    const addSize = () => updateField('sizes', [...formData.sizes, { ...EMPTY_SIZE, unit: getVariationUnit(formData.variation_type) }]);

    const changeVariationType = (variationType) => {
        setFormData((prev) => {
            const defaults = DEFAULT_VARIATIONS[variationType] || DEFAULT_VARIATIONS.weight;
            const sizes = prev.sizes?.length && prev.sizes.some((size) => String(size.weight).trim())
                ? prev.sizes.map((size) => ({
                    ...size,
                    unit: getVariationUnit(variationType),
                    value: parseVariationValue(size.weight),
                }))
                : defaults.map((weight) => ({
                    ...EMPTY_SIZE,
                    weight,
                    unit: getVariationUnit(variationType),
                    value: parseVariationValue(weight),
                }));
            return { ...prev, variation_type: variationType, sizes };
        });
    };

    const updateImages = (nextImages) => {
        setFormData((prev) => ({
            ...prev,
            images: nextImages,
            image: getImageUrl(nextImages[0]) || '',
        }));
    };

    const savedPublicIds = React.useMemo(() => {
        const ids = new Set();
        if (editingProduct?.public_id) ids.add(editingProduct.public_id);
        for (const item of (editingProduct?.images || [])) {
            if (item && typeof item === 'object' && item.public_id) {
                ids.add(item.public_id);
            }
        }
        return ids;
    }, [editingProduct]);

    return (
        <div
            className="fixed inset-0 bg-black/60 flex items-end sm:items-center justify-center z-50 p-0 sm:p-4"
            data-testid="product-modal"
            onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
        >
            <div
                className="bg-white w-full sm:max-w-3xl shadow-2xl max-h-[94vh] sm:max-h-[92vh] flex flex-col overflow-hidden"
                style={{ borderRadius: '20px 20px 0 0' }}
            >
                {/* Drag handle — mobile only */}
                <div className="flex justify-center pt-3 pb-1 sm:hidden flex-shrink-0">
                    <div className="w-10 h-1 bg-gray-200 rounded-full" />
                </div>

                {/* Modal Header */}
                <div className="flex items-center justify-between px-5 sm:px-8 py-4 border-b border-khajur-border flex-shrink-0">
                    <div>
                        <p className="text-xs uppercase tracking-widest text-khajur-gold mb-0.5 font-semibold">
                            {editingProduct ? 'Editing Product' : 'New Product'}
                        </p>
                        <h2 className="font-serif text-xl sm:text-2xl font-medium text-khajur-primary">
                            {editingProduct ? 'Update Product' : 'Add Product'}
                        </h2>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="text-khajur-dark/40 hover:text-khajur-primary transition-colors p-2 hover:bg-khajur-cream"
                        style={{ borderRadius: '999px' }}
                        aria-label="Close modal"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {/* Form Body */}
                <form onSubmit={onSubmit} className="overflow-y-auto px-5 sm:px-8 py-5 space-y-5 flex-1">

                    {/* Row 1: Name + Category */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                        <FormField label="Product Name" required>
                            <input
                                type="text"
                                required
                                value={formData.name}
                                onChange={(e) => updateField('name', capitalizeWords(e.target.value))}
                                placeholder="e.g. Premium Medjool Dates"
                                className={inputCls}
                                style={{ borderRadius: '10px' }}
                                data-testid="product-name-input"
                            />
                        </FormField>

                        <FormField label="Category" required>
                            <select
                                required
                                value={formData.category}
                                onChange={(e) => updateField('category', e.target.value)}
                                className={`${inputCls} cursor-pointer`}
                                style={{ borderRadius: '10px' }}
                                data-testid="product-category-input"
                            >
                                <option value="">Select a category…</option>
                                {categories.map((cat) => (
                                    <option key={cat.id} value={cat.slug}>{cat.name}</option>
                                ))}
                            </select>
                        </FormField>
                    </div>

                    {/* Description */}
                    <FormField label="Description" required>
                        <textarea
                            required
                            rows={4}
                            value={formData.description}
                            onChange={(e) => updateField('description', e.target.value)}
                            placeholder="Write a detailed product description…"
                            className={`${inputCls} resize-none`}
                            style={{ borderRadius: '10px' }}
                            data-testid="product-description-input"
                        />
                    </FormField>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                        <FormField label="Variation Type" required>
                            <select
                                value={formData.variation_type || 'weight'}
                                onChange={(e) => changeVariationType(e.target.value)}
                                className={`${inputCls} cursor-pointer`}
                                style={{ borderRadius: '10px' }}
                            >
                                {VARIATION_TYPES.map((type) => (
                                    <option key={type.value} value={type.value}>{type.label}</option>
                                ))}
                            </select>
                        </FormField>

                        {formData.variation_type === 'bulk_unit' && (
                            <label className="flex items-end gap-3 pb-2">
                                <input
                                    type="checkbox"
                                    checked={Boolean(formData.customization_enabled)}
                                    onChange={(e) => updateField('customization_enabled', e.target.checked)}
                                    className="w-4 h-4"
                                />
                                <span className="text-xs font-bold text-khajur-dark/70">
                                    Enable customized quantity/design enquiries
                                </span>
                            </label>
                        )}
                    </div>

                    {/* Row 2: Original Price, Delivery Charge, Stock */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
                        <FormField label="Original Price (₹)" hint="Shown as strikethrough price">
                            <input
                                type="number"
                                min="0"
                                step="0.01"
                                value={formData.original_price}
                                onChange={(e) => updateField('original_price', e.target.value)}
                                placeholder="0.00"
                                className={inputCls}
                                style={{ borderRadius: '10px' }}
                            />
                        </FormField>

                        <FormField label="Delivery Charge (₹)" required>
                            <input
                                type="number"
                                required
                                min="0"
                                step="0.01"
                                value={formData.delivery_charge}
                                onChange={(e) => updateField('delivery_charge', e.target.value)}
                                placeholder="0.00"
                                className={inputCls}
                                style={{ borderRadius: '10px' }}
                                data-testid="product-delivery-input"
                            />
                        </FormField>

                        <FormField label="Stock" required>
                            <input
                                type="number"
                                required
                                min="0"
                                step="1"
                                value={formData.stock}
                                onChange={(e) => updateField('stock', e.target.value)}
                                placeholder="0"
                                className={inputCls}
                                style={{ borderRadius: '10px' }}
                                data-testid="product-stock-input"
                            />
                        </FormField>
                    </div>

                    {/* Sizes & Pricing Section */}
                    <div>
                        <div className="flex items-center justify-between mb-2">
                            <div>
                                <p className="text-xs font-bold text-khajur-dark/60 uppercase tracking-wide mb-0.5">
                                    Sizes &amp; Pricing
                                </p>
                                <p className="text-xs text-khajur-dark/40">
                                    Cost price → system applies 2.36% Razorpay adjustment + custom rounding. Original price saved as entered.
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={addSize}
                                className="flex items-center gap-1.5 px-3 py-1.5 bg-khajur-gold/10 border border-khajur-gold/30 text-khajur-gold text-xs font-bold hover:bg-khajur-gold/20 transition-colors flex-shrink-0"
                                style={{ borderRadius: '8px' }}
                            >
                                <Plus className="w-3.5 h-3.5" />
                                Add Size
                            </button>
                        </div>

                        <div className="space-y-2.5">
                            {formData.sizes.map((item, index) => (
                                <SizeRow
                                    key={index}
                                    item={item}
                                    index={index}
                                    onChange={updateSize}
                                    onRemove={removeSize}
                                    canRemove={formData.sizes.length > 1}
                                />
                            ))}
                        </div>
                    </div>

                    {/* Multi-Image Manager */}
                    <ProductImagesManager
                        images={formData.images || []}
                        onChangeImages={updateImages}
                        token={token}
                        savedPublicIds={savedPublicIds}
                    />

                    {/* Featured Toggle */}
                    <label
                        className="flex items-center gap-3 cursor-pointer p-3 border border-khajur-border hover:bg-khajur-cream/50 transition-colors"
                        style={{ borderRadius: '10px' }}
                    >
                        <input
                            type="checkbox"
                            checked={formData.featured}
                            onChange={(e) => updateField('featured', e.target.checked)}
                            className="w-4 h-4 accent-khajur-gold"
                            data-testid="product-featured-input"
                        />
                        <div>
                            <p className="text-sm font-semibold text-khajur-dark">Mark as Featured Product</p>
                            <p className="text-xs text-khajur-dark/50">Featured products are highlighted on the home page</p>
                        </div>
                        <Star className={`w-4 h-4 ml-auto flex-shrink-0 ${formData.featured ? 'text-khajur-gold fill-khajur-gold' : 'text-khajur-dark/20'}`} />
                    </label>

                    {/* Action Buttons */}
                    <div className="flex gap-3 pt-2 pb-4">
                        <button
                            type="submit"
                            disabled={saving}
                            className="flex-1 flex items-center justify-center gap-2 bg-khajur-gold text-khajur-primary hover:bg-khajur-gold/90 px-6 py-3 text-sm font-bold uppercase tracking-widest disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                            style={{ borderRadius: '10px' }}
                            data-testid="save-product-button"
                        >
                            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                            {editingProduct ? 'Update Product' : 'Add Product'}
                        </button>

                        <button
                            type="button"
                            onClick={onClose}
                            className="flex-1 border border-khajur-border text-khajur-dark/70 hover:bg-khajur-cream px-6 py-3 text-sm font-bold uppercase tracking-widest transition-colors"
                            style={{ borderRadius: '10px' }}
                            data-testid="cancel-product-button"
                        >
                            Cancel
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
};

// ─── Mobile Product Card ───────────────────────────────────────────────────────

const MobileProductCard = ({ product, onEdit, onDelete, onToggleStock, deletingId }) => {
    const inStock = product.stock > 0;
    const lowStock = product.stock > 0 && product.stock < 5;
    const primaryImage = getImageUrl(product.images?.[0]) || product.image;
    const extraCount = (product.images?.length || 0) > 1 ? product.images.length - 1 : 0;

    return (
        <div
            className="border border-khajur-border bg-white shadow-sm overflow-hidden transition-all"
            style={{ borderRadius: '16px' }}
        >
            {/* Top image + info row */}
            <div className="flex gap-3 p-4">
                {/* Product image */}
                <div className="flex-shrink-0 relative">
                    {primaryImage ? (
                        <img
                            src={primaryImage}
                            alt={product.name}
                            className="w-20 h-20 object-cover border border-khajur-border"
                            style={{ borderRadius: '12px' }}
                            onError={(e) => { e.currentTarget.style.display = 'none'; }}
                        />
                    ) : (
                        <div
                            className="w-20 h-20 bg-khajur-cream flex items-center justify-center border border-khajur-border"
                            style={{ borderRadius: '12px' }}
                        >
                            <ImageOff className="w-6 h-6 text-khajur-dark/30" />
                        </div>
                    )}
                    {extraCount > 0 && (
                        <span
                            className="absolute -bottom-1 -right-1 px-1.5 py-0.5 bg-khajur-primary text-white text-[10px] font-bold shadow-sm"
                            style={{ borderRadius: '999px' }}
                        >
                            +{extraCount}
                        </span>
                    )}
                </div>

                {/* Name + category + featured */}
                <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                        <p className="font-bold text-khajur-primary text-sm leading-tight">
                            {product.name}
                        </p>
                        {product.featured && (
                            <Star className="w-4 h-4 text-khajur-gold fill-khajur-gold flex-shrink-0" />
                        )}
                    </div>

                    <div className="flex items-center gap-1.5 mt-1">
                        <Tag className="w-3 h-3 text-khajur-dark/40" />
                        <p className="text-xs text-khajur-dark/50 capitalize">{product.category || 'Uncategorized'}</p>
                    </div>

                    {/* Price + delivery */}
                    <div className="flex items-center gap-3 mt-2.5">
                        <span className="flex items-center gap-0.5 text-sm font-bold text-khajur-gold">
                            <IndianRupee className="w-3.5 h-3.5" />
                            {Number(product.price ?? 0).toFixed(2)}
                        </span>
                        <span className="flex items-center gap-0.5 text-xs text-khajur-dark/50">
                            <Truck className="w-3 h-3" />
                            ₹{Number(product.delivery_charge ?? 0).toFixed(2)}
                        </span>
                    </div>
                </div>
            </div>

            {/* Stats row */}
            <div className="grid grid-cols-3 divide-x divide-khajur-border border-t border-khajur-border">
                {/* Stock count */}
                <div className="flex flex-col items-center py-2.5 px-2">
                    <p className="text-[9px] uppercase tracking-wider text-khajur-dark/40 font-bold mb-0.5">Stock</p>
                    <span className={`text-sm font-bold ${product.stock <= 0 ? 'text-red-500' : lowStock ? 'text-orange-500' : 'text-khajur-primary'}`}>
                        {product.stock}
                    </span>
                    {lowStock && (
                        <div className="flex items-center gap-0.5 mt-0.5">
                            <AlertTriangle className="w-2.5 h-2.5 text-orange-400" />
                            <span className="text-[9px] text-orange-500 font-semibold">Low</span>
                        </div>
                    )}
                </div>

                {/* Status toggle */}
                <div className="flex flex-col items-center justify-center py-2.5 px-2">
                    <p className="text-[9px] uppercase tracking-wider text-khajur-dark/40 font-bold mb-1">Status</p>
                    <button
                        type="button"
                        onClick={() => onToggleStock(product)}
                        className="flex items-center gap-1 hover:opacity-70 transition-opacity"
                        data-testid={`toggle-stock-${product.id}`}
                        aria-label={`Toggle stock for ${product.name}`}
                    >
                        {inStock ? (
                            <>
                                <ToggleRight className="w-5 h-5 text-green-500" />
                                <span className="text-[10px] font-bold text-green-600">In Stock</span>
                            </>
                        ) : (
                            <>
                                <ToggleLeft className="w-5 h-5 text-red-400" />
                                <span className="text-[10px] font-bold text-red-500">Out of Stock</span>
                            </>
                        )}
                    </button>
                </div>

                {/* Featured */}
                <div className="flex flex-col items-center justify-center py-2.5 px-2">
                    <p className="text-[9px] uppercase tracking-wider text-khajur-dark/40 font-bold mb-1">Featured</p>
                    <Star className={`w-4 h-4 ${product.featured ? 'text-khajur-gold fill-khajur-gold' : 'text-gray-300'}`} />
                </div>
            </div>

            {/* Action row */}
            <div className="flex gap-2.5 p-3 bg-khajur-cream/30 border-t border-khajur-border/50">
                <button
                    type="button"
                    onClick={() => onEdit(product)}
                    className="flex-1 flex items-center justify-center gap-2 py-2.5 px-3 bg-khajur-primary text-white text-xs font-bold hover:bg-khajur-primary/90 transition-colors"
                    style={{ borderRadius: '10px' }}
                    data-testid={`edit-product-${product.id}`}
                >
                    <Edit className="w-3.5 h-3.5" />
                    Edit
                </button>

                <button
                    type="button"
                    onClick={() => onDelete(product.id)}
                    disabled={deletingId === product.id}
                    className="flex items-center justify-center gap-1.5 py-2.5 px-4 bg-red-50 border border-red-200 text-red-500 text-xs font-bold hover:bg-red-100 transition-colors disabled:opacity-40"
                    style={{ borderRadius: '10px' }}
                    data-testid={`delete-product-${product.id}`}
                >
                    {deletingId === product.id
                        ? <Loader2 className="w-4 h-4 animate-spin" />
                        : <Trash2 className="w-4 h-4" />
                    }
                    Delete
                </button>
            </div>
        </div>
    );
};

// ─── Desktop Product Table ─────────────────────────────────────────────────────

const ProductTable = ({ items, showCategoryColumn = true, onEdit, onDelete, onToggleStock, deletingId }) => (
    <div className="overflow-x-auto">
        <table className="w-full text-sm">
            <thead className="bg-khajur-cream border-b border-khajur-border">
                <tr>
                    {['Image', 'Name', ...(showCategoryColumn ? ['Category'] : []), 'Price', 'Delivery', 'Stock', 'Status', 'Actions'].map((col) => (
                        <th
                            key={col}
                            className={`px-4 py-3.5 text-xs font-bold text-khajur-dark/60 uppercase tracking-wide whitespace-nowrap ${col === 'Actions' ? 'text-right' : 'text-left'}`}
                        >
                            {col}
                        </th>
                    ))}
                </tr>
            </thead>

            <tbody className="divide-y divide-khajur-border bg-white">
                {items.length === 0 ? (
                    <tr>
                        <td colSpan={showCategoryColumn ? 8 : 7}>
                            <div className="flex flex-col items-center justify-center py-20 text-khajur-dark/30">
                                <Package className="w-12 h-12 mb-3" />
                                <p className="text-sm font-medium">No products found</p>
                            </div>
                        </td>
                    </tr>
                ) : (
                    items.map((product) => {
                        const lowStock = product.stock > 0 && product.stock < 5;
                        const primaryImage = getImageUrl(product.images?.[0]) || product.image;
                        const extraCount = (product.images?.length || 0) > 1 ? product.images.length - 1 : 0;

                        return (
                            <tr key={product.id} className="hover:bg-khajur-cream/40 transition-colors align-middle">

                                {/* Image */}
                                <td className="px-4 py-3.5">
                                    <div className="relative w-14 h-14">
                                        {primaryImage ? (
                                            <img
                                                src={primaryImage}
                                                alt={product.name}
                                                className="w-14 h-14 object-cover border border-khajur-border"
                                                style={{ borderRadius: '10px' }}
                                                onError={(e) => { e.currentTarget.style.display = 'none'; }}
                                            />
                                        ) : (
                                            <div
                                                className="w-14 h-14 bg-khajur-cream flex items-center justify-center border border-khajur-border"
                                                style={{ borderRadius: '10px' }}
                                            >
                                                <ImageOff className="w-5 h-5 text-khajur-dark/30" />
                                            </div>
                                        )}
                                        {extraCount > 0 && (
                                            <span
                                                className="absolute -bottom-1 -right-1 px-1.5 py-0.5 bg-khajur-primary text-white text-[9px] font-bold shadow-sm"
                                                style={{ borderRadius: '999px' }}
                                                title={`${product.images.length} images`}
                                            >
                                                +{extraCount}
                                            </span>
                                        )}
                                    </div>
                                </td>

                                {/* Name */}
                                <td className="px-4 py-3.5">
                                    <div className="flex items-center gap-1.5">
                                        <p className="font-semibold text-khajur-primary">{product.name}</p>
                                        {product.featured && (
                                            <Star className="w-3.5 h-3.5 text-khajur-gold fill-khajur-gold flex-shrink-0" title="Featured" />
                                        )}
                                    </div>
                                    {product.weight && (
                                        <p className="text-xs text-khajur-dark/50 mt-0.5">{product.weight}</p>
                                    )}
                                </td>

                                {/* Category */}
                                {showCategoryColumn && (
                                    <td className="px-4 py-3.5 text-khajur-dark/70 capitalize text-xs">
                                        <span
                                            className="inline-block px-2 py-0.5 bg-khajur-cream border border-khajur-border text-khajur-dark/70 font-medium"
                                            style={{ borderRadius: '6px' }}
                                        >
                                            {product.category || 'Uncategorized'}
                                        </span>
                                    </td>
                                )}

                                {/* Price */}
                                <td className="px-4 py-3.5 font-bold text-khajur-gold whitespace-nowrap">
                                    ₹{Number(product.price ?? 0).toFixed(2)}
                                </td>

                                {/* Delivery */}
                                <td className="px-4 py-3.5 text-khajur-dark/60 whitespace-nowrap text-xs">
                                    ₹{Number(product.delivery_charge ?? 0).toFixed(2)}
                                </td>

                                {/* Stock */}
                                <td className="px-4 py-3.5">
                                    <div className="flex items-center gap-1">
                                        <span className={`text-sm font-bold ${product.stock <= 0 ? 'text-red-500' : lowStock ? 'text-orange-500' : 'text-khajur-dark/70'}`}>
                                            {product.stock}
                                        </span>
                                        {lowStock && (
                                            <AlertTriangle className="w-3.5 h-3.5 text-orange-400" title="Low stock" />
                                        )}
                                    </div>
                                </td>

                                {/* Status toggle */}
                                <td className="px-4 py-3.5">
                                    <button
                                        type="button"
                                        onClick={() => onToggleStock(product)}
                                        className="flex items-center gap-1.5 hover:opacity-70 transition-opacity"
                                        data-testid={`toggle-stock-${product.id}`}
                                        aria-label={`Toggle stock for ${product.name}`}
                                    >
                                        {product.stock > 0 ? (
                                            <>
                                                <ToggleRight className="w-6 h-6 text-green-500" />
                                                <span className="text-xs font-semibold text-green-600">In Stock</span>
                                            </>
                                        ) : (
                                            <>
                                                <ToggleLeft className="w-6 h-6 text-red-400" />
                                                <span className="text-xs font-semibold text-red-500">Out of Stock</span>
                                            </>
                                        )}
                                    </button>
                                </td>

                                {/* Actions */}
                                <td className="px-4 py-3.5">
                                    <div className="flex items-center justify-end gap-2">
                                        <button
                                            type="button"
                                            onClick={() => onEdit(product)}
                                            className="flex items-center gap-1 px-2.5 py-1.5 bg-khajur-primary/5 border border-khajur-primary/20 text-khajur-primary hover:bg-khajur-primary hover:text-white transition-colors font-semibold text-xs"
                                            style={{ borderRadius: '8px' }}
                                            aria-label={`Edit ${product.name}`}
                                            data-testid={`edit-product-${product.id}`}
                                        >
                                            <Edit className="w-3.5 h-3.5" />
                                            Edit
                                        </button>

                                        <button
                                            type="button"
                                            onClick={() => onDelete(product.id)}
                                            disabled={deletingId === product.id}
                                            className="flex items-center gap-1 px-2.5 py-1.5 bg-red-50 border border-red-100 text-red-500 hover:bg-red-500 hover:text-white transition-colors font-semibold text-xs disabled:opacity-40"
                                            style={{ borderRadius: '8px' }}
                                            aria-label={`Delete ${product.name}`}
                                            data-testid={`delete-product-${product.id}`}
                                        >
                                            {deletingId === product.id
                                                ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                                : <Trash2 className="w-3.5 h-3.5" />
                                            }
                                            Del
                                        </button>
                                    </div>
                                </td>

                            </tr>
                        );
                    })
                )}
            </tbody>
        </table>
    </div>
);

// ─── Main AdminProducts Component ──────────────────────────────────────────────

const AdminProducts = () => {
    const { token } = useAuth();
    const navigate = useNavigate();

    const [products, setProducts] = useState([]);
    const [categories, setCategories] = useState([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [saving, setSaving] = useState(false);
    const [deletingId, setDeletingId] = useState(null);
    const [showModal, setShowModal] = useState(false);
    const [editingProduct, setEditingProduct] = useState(null);
    const [formData, setFormData] = useState(INITIAL_FORM);
    const [searchQuery, setSearchQuery] = useState('');
    const [viewMode, setViewMode] = useState('list');

    const authHeaders = { headers: { Authorization: `Bearer ${token}` } };

    // ─── Fetch Products & Categories ──────────────────────────────────────────

    const fetchData = useCallback(async (silent = false) => {
        if (silent) setRefreshing(true); else setLoading(true);
        try {
            const [productsRes, categoriesRes] = await Promise.all([
                axios.get(`${API}/admin/products`, authHeaders),
                axios.get(`${API}/categories`, authHeaders),
            ]);
            setProducts(productsRes.data);
            setCategories(categoriesRes.data);
        } catch (error) {
            console.error('Failed to load admin products:', error);
            toast.error('Failed to load products. Please try again.');
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    }, [token]); // eslint-disable-line react-hooks/exhaustive-deps

    useEffect(() => { fetchData(); }, [fetchData]);

    // ─── Modal Helpers ─────────────────────────────────────────────────────────

    const openAddModal = () => { setEditingProduct(null); setFormData({ ...INITIAL_FORM, sizes: [{ ...EMPTY_SIZE }], images: [] }); setShowModal(true); };
    const openEditModal = (product) => { setEditingProduct(product); setFormData(productToForm(product)); setShowModal(true); };
    const closeModal = () => { setShowModal(false); setEditingProduct(null); };

    // ─── Save Product ──────────────────────────────────────────────────────────

    const handleSubmit = async (event) => {
        event.preventDefault();

        const imagesList = normalizeImagesList(null, formData.images?.length ? formData.images : [formData.image]);
        if (!imagesList.length) {
            toast.error('Please upload or add at least one product image.');
            return;
        }

        if (!formData.sizes.length) { toast.error('Add at least one size variant.'); return; }

        const invalidSize = formData.sizes.some((size) =>
            !String(size.weight).trim() || size.cost_price === '' ||
            !Number.isFinite(Number(size.cost_price)) || Number(size.cost_price) < 0
        );
        if (invalidSize) { toast.error('Please enter a valid weight and cost price for every size.'); return; }

        const invalidOriginalPrice = formData.sizes.some((size) =>
            size.original_price !== '' && (!Number.isFinite(Number(size.original_price)) || Number(size.original_price) < 0)
        );
        if (invalidOriginalPrice) { toast.error('Please enter valid original prices.'); return; }

        const invalidStock = formData.sizes.some((size) =>
            size.stock === '' || !Number.isInteger(Number(size.stock)) || Number(size.stock) < 0
        );
        if (invalidStock) { toast.error('Please enter valid stock for every variation.'); return; }

        setSaving(true);
        try {
            const payload = buildProductPayload(formData);
            if (editingProduct) {
                await axios.put(`${API}/admin/products/${editingProduct.id}`, payload, authHeaders);
                toast.success('Product updated successfully.');
            } else {
                await axios.post(`${API}/admin/products`, payload, authHeaders);
                toast.success('Product added successfully.');
            }
            closeModal();
            await fetchData();
        } catch (error) {
            console.error('Failed to save product:', error);
            toast.error(error.response?.data?.detail || 'Failed to save product.');
        } finally {
            setSaving(false);
        }
    };

    // ─── Delete Product ────────────────────────────────────────────────────────

    const handleDelete = async (productId) => {
        if (!window.confirm('Are you sure you want to delete this product? This cannot be undone.')) return;
        setDeletingId(productId);
        try {
            await axios.delete(`${API}/admin/products/${productId}`, authHeaders);
            setProducts((prev) => prev.filter((p) => p.id !== productId));
            toast.success('Product deleted.');
        } catch (error) {
            console.error('Failed to delete product:', error);
            toast.error('Failed to delete product.');
        } finally {
            setDeletingId(null);
        }
    };

    // ─── Stock Toggle ──────────────────────────────────────────────────────────

    const toggleStock = async (product) => {
        const newStock = product.stock > 0 ? 0 : 10;
        try {
            await axios.put(`${API}/admin/products/${product.id}`, { stock: newStock }, authHeaders);
            setProducts((prev) => prev.map((item) => item.id === product.id ? { ...item, stock: newStock } : item));
            toast.success(newStock > 0 ? 'Product marked as in stock.' : 'Product marked as out of stock.');
        } catch (error) {
            console.error('Failed to update stock:', error);
            toast.error('Failed to update stock status.');
        }
    };

    // ─── Filter + Category Groups ──────────────────────────────────────────────

    const filteredProducts = products.filter((product) => {
        const q = searchQuery.toLowerCase();
        return !q || product.name?.toLowerCase().includes(q) || product.category?.toLowerCase().includes(q);
    });

    const categoryGroups = categories
        .map((cat) => ({
            key: cat.slug,
            name: cat.name,
            items: filteredProducts.filter((p) => (p.category || '').toLowerCase() === (cat.slug || '').toLowerCase()),
        }))
        .filter((g) => g.items.length > 0);

    const knownSlugs = new Set(categories.map((c) => (c.slug || '').toLowerCase()));
    const uncategorizedProducts = filteredProducts.filter((p) => !knownSlugs.has((p.category || '').toLowerCase()));
    if (uncategorizedProducts.length > 0) categoryGroups.push({ key: 'uncategorized', name: 'Uncategorized', items: uncategorizedProducts });

    // ─── Loading Screen ────────────────────────────────────────────────────────

    if (loading) {
        return (
            <div className="min-h-screen flex flex-col items-center justify-center gap-3 text-khajur-dark/50 bg-white">
                <Loader2 className="w-9 h-9 animate-spin text-khajur-primary" />
                <p className="text-sm font-medium">Loading products…</p>
            </div>
        );
    }

    // ─── Shared action props ───────────────────────────────────────────────────
    const tableActions = { onEdit: openEditModal, onDelete: handleDelete, onToggleStock: toggleStock, deletingId };

    // ─── Main Render ───────────────────────────────────────────────────────────

    return (
        <div className="min-h-screen py-20 bg-white" data-testid="admin-products-page">
            <div className="max-w-7xl mx-auto px-4 md:px-8 lg:px-12">

                {/* ── Page Header ── */}
                <div className="flex items-start gap-3 mb-8">

                    {/* Back button */}
                    <button
                        type="button"
                        onClick={() => navigate('/admin/dashboard')}
                        className="mt-1.5 flex items-center justify-center w-9 h-9 rounded-full border border-khajur-border text-khajur-primary hover:text-khajur-gold hover:border-khajur-gold transition-colors flex-shrink-0"
                        style={{ borderRadius: '999px' }}
                        aria-label="Back to dashboard"
                        data-testid="back-to-dashboard"
                    >
                        <ChevronLeft className="w-5 h-5" />
                    </button>

                    {/* Title */}
                    <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-0.5">
                            <span className="inline-block w-2 h-2 rounded-full bg-green-500 flex-shrink-0" style={{ borderRadius: '999px' }} />
                            <p className="text-xs uppercase tracking-widest text-khajur-gold font-semibold">
                                KhajurKart Administrator
                            </p>
                        </div>
                        <h1 className="font-serif text-3xl md:text-4xl font-medium text-khajur-primary leading-tight">
                            Manage Products
                        </h1>
                    </div>

                    {/* Right: Refresh + Add Product */}
                    <div className="flex items-center gap-2 flex-shrink-0">
                        <button
                            onClick={() => fetchData(true)}
                            disabled={refreshing}
                            className="flex items-center justify-center w-9 h-9 border border-khajur-border text-khajur-primary hover:bg-khajur-cream transition-colors disabled:opacity-50"
                            style={{ borderRadius: '999px' }}
                            aria-label="Refresh products"
                        >
                            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
                        </button>

                        <button
                            type="button"
                            onClick={openAddModal}
                            className="flex items-center gap-2 bg-khajur-gold text-khajur-primary hover:bg-khajur-gold/90 px-4 py-2.5 text-xs font-bold uppercase tracking-widest transition-colors shadow-sm"
                            style={{ borderRadius: '10px' }}
                            data-testid="add-product-button"
                        >
                            <Plus className="w-4 h-4" />
                            <span className="hidden sm:inline">Add Product</span>
                            <span className="sm:hidden">Add</span>
                        </button>
                    </div>
                </div>

                {/* ── Search + View Toggle ── */}
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 mb-5">

                    {/* Search */}
                    <div className="relative flex-1">
                        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-khajur-dark/30 pointer-events-none" />
                        <input
                            type="text"
                            placeholder="Search by name or category…"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            className="w-full pl-10 pr-4 py-3 text-sm border border-khajur-border bg-white text-khajur-primary placeholder:text-khajur-dark/30 focus:outline-none focus:ring-2 focus:ring-khajur-gold shadow-sm"
                            style={{ borderRadius: '12px' }}
                        />
                    </div>

                    {/* View mode toggle */}
                    <div
                        className="inline-flex border border-khajur-border bg-khajur-cream/40 p-1 flex-shrink-0"
                        role="group"
                        aria-label="Product display mode"
                        style={{ borderRadius: '12px' }}
                    >
                        {[
                            { mode: 'list', label: 'List', Icon: List },
                            { mode: 'category', label: 'Category', Icon: LayoutGrid },
                        ].map(({ mode, label, Icon }) => (
                            <button
                                key={mode}
                                type="button"
                                onClick={() => setViewMode(mode)}
                                aria-pressed={viewMode === mode}
                                className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold uppercase tracking-wide transition-colors ${viewMode === mode ? 'bg-khajur-primary text-white shadow-sm' : 'text-khajur-dark/60 hover:text-khajur-primary'}`}
                                style={{ borderRadius: '8px' }}
                                data-testid={`products-${mode}-view`}
                            >
                                <Icon className="w-3.5 h-3.5" />
                                {label}
                            </button>
                        ))}
                    </div>
                </div>

                {/* ── Results Count ── */}
                <p className="text-sm text-khajur-dark/50 mb-5">
                    Showing{' '}
                    <span className="font-bold text-khajur-primary">{filteredProducts.length}</span>
                    {' '}of{' '}
                    <span className="font-bold text-khajur-primary">{products.length}</span>
                    {' '}products
                </p>

                {/* ══════════════════════════════════════════════════════════════
                    MOBILE: Product Cards  (< md)
                ══════════════════════════════════════════════════════════════ */}
                <div className="md:hidden">
                    {viewMode === 'list' ? (
                        <div className="space-y-4">
                            {filteredProducts.length === 0 ? (
                                <div className="border border-khajur-border bg-white py-16 text-center shadow-sm" style={{ borderRadius: '16px' }}>
                                    <Package className="w-12 h-12 mx-auto mb-3 text-khajur-dark/30" />
                                    <p className="text-sm font-medium text-khajur-dark/50">No products found</p>
                                </div>
                            ) : (
                                filteredProducts.map((product) => (
                                    <MobileProductCard key={product.id} product={product} onEdit={openEditModal} onDelete={handleDelete} onToggleStock={toggleStock} deletingId={deletingId} />
                                ))
                            )}
                        </div>
                    ) : (
                        <div className="space-y-6">
                            {categoryGroups.length === 0 ? (
                                <div className="border border-khajur-border bg-white py-16 text-center shadow-sm" style={{ borderRadius: '16px' }}>
                                    <Package className="w-12 h-12 mx-auto mb-3 text-khajur-dark/30" />
                                    <p className="text-sm font-medium text-khajur-dark/50">No products found</p>
                                </div>
                            ) : (
                                categoryGroups.map((group) => (
                                    <div key={group.key}>
                                        <div className="flex items-center justify-between gap-3 px-4 py-3 bg-khajur-cream border border-khajur-border mb-3" style={{ borderRadius: '12px' }}>
                                            <h2 className="font-serif text-lg font-medium text-khajur-primary">{group.name}</h2>
                                            <span
                                                className="inline-flex items-center justify-center min-w-7 h-7 px-2 bg-white border border-khajur-border text-xs font-bold text-khajur-primary"
                                                style={{ borderRadius: '999px' }}
                                            >
                                                {group.items.length}
                                            </span>
                                        </div>
                                        <div className="space-y-3.5">
                                            {group.items.map((product) => (
                                                <MobileProductCard key={product.id} product={product} onEdit={openEditModal} onDelete={handleDelete} onToggleStock={toggleStock} deletingId={deletingId} />
                                            ))}
                                        </div>
                                    </div>
                                ))
                            )}
                        </div>
                    )}
                </div>

                {/* ══════════════════════════════════════════════════════════════
                    DESKTOP: Product Table  (≥ md)
                ══════════════════════════════════════════════════════════════ */}
                <div className="hidden md:block">
                    {viewMode === 'list' ? (
                        <div className="border border-khajur-border shadow-sm overflow-hidden" style={{ borderRadius: '16px' }}>
                            <ProductTable items={filteredProducts} showCategoryColumn {...tableActions} />
                        </div>
                    ) : (
                        <div className="space-y-6">
                            {categoryGroups.length === 0 ? (
                                <div className="border border-khajur-border shadow-sm overflow-hidden" style={{ borderRadius: '16px' }}>
                                    <ProductTable items={[]} showCategoryColumn={false} {...tableActions} />
                                </div>
                            ) : (
                                categoryGroups.map((group) => (
                                    <section key={group.key} className="border border-khajur-border bg-white shadow-sm overflow-hidden" style={{ borderRadius: '16px' }}>
                                        <div className="flex items-center justify-between gap-3 px-5 py-4 bg-khajur-cream border-b border-khajur-border">
                                            <div>
                                                <h2 className="font-serif text-xl font-medium text-khajur-primary">{group.name}</h2>
                                                <p className="text-xs text-khajur-dark/50 mt-0.5">{group.items.length} {group.items.length === 1 ? 'product' : 'products'} in this category</p>
                                            </div>
                                            <span
                                                className="inline-flex items-center justify-center min-w-8 h-8 px-2 bg-white border border-khajur-border text-xs font-bold text-khajur-primary"
                                                style={{ borderRadius: '999px' }}
                                            >
                                                {group.items.length}
                                            </span>
                                        </div>
                                        <ProductTable items={group.items} showCategoryColumn={false} {...tableActions} />
                                    </section>
                                ))
                            )}
                        </div>
                    )}
                </div>

            </div>

            {/* ── Product Modal ── */}
            {showModal && (
                <ProductModal
                    editingProduct={editingProduct}
                    formData={formData}
                    setFormData={setFormData}
                    categories={categories}
                    onSubmit={handleSubmit}
                    onClose={closeModal}
                    saving={saving}
                    token={token}
                />
            )}
        </div>
    );
};

export default AdminProducts;
