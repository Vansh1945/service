import axiosInstance from "../api/axiosInstance";

export const getSystemSetting = () => {
    return axiosInstance.get("/system-setting/system-data", {
        params: { _t: Date.now() }
    });
};

export const getCategories = () => {
    return axiosInstance.get("/system-setting/categories");
};

export const getBanners = () => {
    return axiosInstance.get("/system-setting/banners");
};

// Admin Reletad routes
export const getCategoriesAdmin = () => {
    return axiosInstance.get("/system-setting/admin/categories");
};

export const getBannersAdmin = () => {
    return axiosInstance.get("/system-setting/admin/banners");
};

export const getSystemSettingAdmin = () => {
    return axiosInstance.get("/system-setting/admin/system-setting", {
        params: { _t: Date.now() }
    });
};

export const updateSystemSetting = (data) => {
    return axiosInstance.put("/system-setting/admin/system-setting", data);
};

export const createCategory = (data) => {
    return axiosInstance.post("/system-setting/admin/categories", data, {
        headers: {
            "Content-Type": "multipart/form-data"
        }
    });
};

export const updateCategory = (id, data) => {
    return axiosInstance.put(`/system-setting/admin/categories/${id}`, data, {
        headers: {
            "Content-Type": "multipart/form-data"
        }
    });
};

export const deleteCategory = (id) => {
    return axiosInstance.delete(`/system-setting/admin/categories/${id}`);
};

export const toggleCategoryStatus = (id) => {
    return axiosInstance.patch(`/system-setting/admin/categories/${id}/toggle`);
};

export const createBanner = (data) => {
    return axiosInstance.post("/system-setting/admin/banners", data, {
        headers: {
            "Content-Type": "multipart/form-data"
        }
    });
};

export const updateBanner = (id, data) => {
    return axiosInstance.put(`/system-setting/admin/banners/${id}`, data, {
        headers: {
            "Content-Type": "multipart/form-data"
        }
    });
};
export const deleteBanner = (id) => {
    return axiosInstance.delete(`/system-setting/admin/banners/${id}`);
};
export const getBrandingSettings = (role, params = {}) => {
    return axiosInstance.get(`/system-setting/settings/branding/${role}`, { params });
};
export const updateBrandingSettings = (role, data) => {
    return axiosInstance.put(`/system-setting/settings/branding/${role}`, data);
};

export const publishBrandingSettings = (role, data) => {
    return axiosInstance.post(`/system-setting/settings/branding/${role}/publish`, data);
};

export const uploadBrandingAsset = (role, formData) => {
    return axiosInstance.post(`/system-setting/settings/branding/${role}/upload`, formData, {
        headers: {
            "Content-Type": "multipart/form-data"
        }
    });
};
export const getEmailTemplates = () => {
    return axiosInstance.get("/system-setting/settings/email-templates");
};

export const updateEmailTemplate = (type, data) => {
    return axiosInstance.put(`/system-setting/settings/email-templates/${type}`, data);
};

export const previewEmailTemplate = (data) => {
    return axiosInstance.post("/system-setting/settings/email-templates/preview", data);
};

export const testSendEmailTemplate = (data) => {
    return axiosInstance.post("/system-setting/settings/email-templates/test", data);
};

export const restoreDefaultTemplate = (data) => {
    return axiosInstance.post("/system-setting/settings/email-templates/restore", data);
};

// Dynamic Template APIs
export const getTemplates = () => {
    return axiosInstance.get("/templates");
};

export const getTemplateByKey = (key) => {
    return axiosInstance.get(`/templates/${key}`);
};

export const saveTemplateVersion = (key, data) => {
    return axiosInstance.post(`/templates/${key}/version`, data);
};

export const publishTemplateVersion = (key, version) => {
    return axiosInstance.post(`/templates/${key}/version/${version}/publish`);
};

export const restoreTemplateVersion = (key, version) => {
    return axiosInstance.post(`/templates/${key}/version/${version}/restore`);
};

export const duplicateTemplateVersion = (key, version) => {
    return axiosInstance.post(`/templates/${key}/version/${version}/duplicate`);
};

export const previewTemplate = (key, data) => {
    return axiosInstance.post(`/templates/${key}/preview`, data, { responseType: 'blob' });
};

// Centralized Remote Config & Release Management APIs
export const getPublicRemoteConfig = (target = "web") => {
    return axiosInstance.get("/system-setting/public-config", {
        params: { target, _t: Date.now() },
    });
};

export const getAdminRemoteConfig = () => {
    return axiosInstance.get("/system-setting/admin/remote-config", {
        params: { _t: Date.now() },
    });
};

export const updateRemoteConfig = (data) => {
    return axiosInstance.put("/system-setting/admin/remote-config", data);
};

export const resetRemoteConfig = (data) => {
    return axiosInstance.post("/system-setting/admin/remote-config/reset", data);
};

export const rollbackRemoteConfig = (configVersion, domains = 'all') => {
    return axiosInstance.post("/system-setting/admin/remote-config/rollback", { configVersion, domains });
};

export const uploadRemoteConfigAsset = (formData) => {
    return axiosInstance.post("/system-setting/admin/remote-config/upload-asset", formData, {
        headers: { "Content-Type": "multipart/form-data" },
    });
};

export const inspectApkRelease = (formData, config = {}) => {
    return axiosInstance.post("/system-setting/admin/releases/inspect-apk", formData, {
        headers: { "Content-Type": "multipart/form-data" },
        ...config,
    });
};

export const uploadApkRelease = (formData, config = {}) => {
    return axiosInstance.post("/system-setting/admin/releases/upload-apk", formData, {
        headers: { "Content-Type": "multipart/form-data" },
        ...config,
    });
};

export const registerApkRelease = (data) => {
    return axiosInstance.post("/system-setting/admin/releases/register", data);
};

export const updateReleaseStatus = (target, releaseId, data) => {
    return axiosInstance.patch(`/system-setting/admin/releases/${target}/${releaseId}/status`, data);
};

export const verifyReleaseStorage = (target) => {
    return axiosInstance.post(`/system-setting/admin/releases/${target}/verify-storage`);
};

export const createMaintenanceSchedule = (data) => {
    return axiosInstance.post("/system-setting/admin/maintenance/schedule", data);
};

export const updateMaintenanceSchedule = (scheduleId, data) => {
    return axiosInstance.patch(`/system-setting/admin/maintenance/${scheduleId}`, data);
};

export const cancelMaintenanceSchedule = (scheduleId) => {
    return axiosInstance.post(`/system-setting/admin/maintenance/${scheduleId}/cancel`);
};

export const completeMaintenanceSchedule = (scheduleId) => {
    return axiosInstance.post(`/system-setting/admin/maintenance/${scheduleId}/complete`);
};

// OTA Live Update Management APIs
export const publishOtaBundle = (formData) => {
    return axiosInstance.post("/system-setting/admin/ota/publish", formData, {
        headers: { "Content-Type": "multipart/form-data" },
    });
};

export const rollbackOtaBundle = (target, toBundleVersion) => {
    return axiosInstance.post("/system-setting/admin/ota/rollback", { target, toBundleVersion });
};

