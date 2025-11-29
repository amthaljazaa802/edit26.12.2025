// Localization Manager - إدارة اللغات والترجمات
class LocalizationManager {
    constructor() {
        this.currentLanguage = localStorage.getItem('language') || 'ar';
        this.translations = {};
        this.ready = false;
        this.init();
    }

    async init() {
        // Load translations
        try {
            const response = await fetch('/static/json/translations.json');
            this.translations = await response.json();
            this.ready = true;
            this.applyLanguage(this.currentLanguage);
        } catch (error) {
            console.error('Failed to load translations:', error);
            this.ready = true; // Mark as ready even on error to prevent hanging
        }
    }

    applyLanguage(lang) {
        this.currentLanguage = lang;
        localStorage.setItem('language', lang);
        
        // Update HTML direction
        const html = document.documentElement;
        html.lang = lang;
        html.dir = lang === 'ar' ? 'rtl' : 'ltr';
        
        // Update body class
        document.body.classList.toggle('rtl', lang === 'ar');
        document.body.classList.toggle('ltr', lang === 'en');
        
        // Update language buttons
        this.updateLanguageButtons(lang);
        
        // Update all translatable elements
        this.updateAllElements();
        
        // Dispatch event for other listeners
        window.dispatchEvent(new CustomEvent('languageChanged', { detail: { language: lang } }));
    }

    updateLanguageButtons(lang) {
        const arBtn = document.getElementById('lang-ar');
        const enBtn = document.getElementById('lang-en');
        
        if (arBtn) {
            arBtn.classList.toggle('active', lang === 'ar');
            arBtn.classList.toggle('inactive', lang !== 'ar');
        }
        if (enBtn) {
            enBtn.classList.toggle('active', lang === 'en');
            enBtn.classList.toggle('inactive', lang !== 'en');
        }
    }

    updateAllElements() {
        // Find all elements with data-i18n attribute
        const elements = document.querySelectorAll('[data-i18n]');
        elements.forEach(element => {
            const key = element.getAttribute('data-i18n');
            const text = this.getText(key);
            
            if (element.tagName === 'INPUT' || element.tagName === 'TEXTAREA') {
                element.placeholder = text;
            } else {
                element.textContent = text;
            }
        });
    }

    getText(key) {
        const keys = key.split('.');
        let value = this.translations[this.currentLanguage];
        
        for (const k of keys) {
            if (value && typeof value === 'object' && k in value) {
                value = value[k];
            } else {
                return key; // Return key if translation not found
            }
        }
        
        return value || key;
    }

    getTextFormatted(key, ...args) {
        let text = this.getText(key);
        args.forEach((arg, index) => {
            text = text.replace(`{${index}}`, arg);
        });
        return text;
    }
}

// Create global instance
const i18n = new LocalizationManager();

// Make i18n available globally
window.i18n = i18n;
