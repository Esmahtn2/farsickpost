// Vercel işlevi. Yönlendirmeler vercel.json içinde (/api/*, /k/*).
// APP_ENABLED=1 değilse yalnızca bekleme listesi ve panel çalışır; 1 ise uygulamanın tamamı açılır.
import { createVercelApp } from '../server/app.js';

export default createVercelApp();
