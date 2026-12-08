import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { Check, Eye, EyeOff } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useAuth } from '../context/AuthContext';
import { ThemeToggle } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';
import { extractApiError } from '../services/api';
import { ROLE_HOME_PATH } from '../types/ccis';
import { BrandMark } from '../components/BrandMark';
import { CLINICAL_EASE } from '../components/MotionPrimitives';
import { Tilt3DCard } from '../components/Tilt3DCard';

interface LoginFormValues {
  email: string;
  password: string;
}

const DEMO_ACCOUNTS = [
  {
    role: 'Patient (Student)',
    name: 'Kwame Mensah',
    email: 'kwame.mensah@st.campus.edu.gh',
  },
  {
    role: 'Receptionist',
    name: 'Gifty Appiah-Kubi',
    email: 'reception@campusclinic.edu.gh',
  },
  {
    role: 'Medical Doctor',
    name: 'Dr. Yaw Asante',
    email: 'dr.asante@campusclinic.edu.gh',
  },
  {
    role: 'Pharmacist',
    name: 'Pharm. Efua Darko',
    email: 'pharmacy@campusclinic.edu.gh',
  },
  {
    role: 'Administrator',
    name: 'Samuel Adjei-Mensah',
    email: 'admin@campusclinic.edu.gh',
  },
];

export function LoginPage() {
  const { login } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [serverError, setServerError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [selectedDemoEmail, setSelectedDemoEmail] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    defaultValues: { email: '', password: '' },
  });

  const onSubmit = async (values: LoginFormValues) => {
    setServerError(null);
    try {
      const user = await login(values.email, values.password);
      toast.success(`Welcome back, ${user.fullName}.`, 'Signed in');
      navigate(ROLE_HOME_PATH[user.role], { replace: true });
    } catch (err) {
      const message = extractApiError(err, 'Invalid email or password.');
      setServerError(message);
      toast.error(message, 'Sign-in failed');
    }
  };

  const fillDemoAccount = (email: string) => {
    setValue('email', email, { shouldValidate: true });
    setValue('password', 'ClinicDemo@2026', { shouldValidate: true });
    setServerError(null);
    setSelectedDemoEmail(email);
  };

  return (
    <div className="min-h-screen bg-[#f7f6f4] dark:bg-stone-950 text-[#191919] dark:text-stone-100 flex flex-col transition-colors duration-200">
      <header className="border-b border-[#191919]/10 dark:border-stone-800 bg-white dark:bg-stone-900">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <Link
            to="/"
            className="inline-flex items-center gap-2.5 text-sm sm:text-base font-bold tracking-tight text-[#8c003b] dark:text-[#ffc712] whitespace-nowrap shrink-0 transition-opacity hover:opacity-90"
          >
            <BrandMark variant="maroon" className="w-10 h-10 shrink-0" />
            <span>USTED Health Services</span>
          </Link>
          <div className="flex items-center gap-3 shrink-0">
            <ThemeToggle />
            <Link
              to="/register"
              className="nav-underline text-xs sm:text-sm font-semibold text-[#8c003b] dark:text-[#ffc712] whitespace-nowrap shrink-0"
            >
              Patient Registration
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-[1060px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 items-stretch">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.36, ease: CLINICAL_EASE }}
          className="lg:col-span-6 rounded-xl border border-[#191919]/10 dark:border-stone-800 bg-white dark:bg-stone-900 shadow-[0_1px_3px_rgba(25,25,25,0.04)] p-6 sm:p-8 lg:p-9 flex flex-col justify-between min-w-0"
        >
          <div>
            <p className="text-xs font-semibold text-[#8c003b] dark:text-[#ffc712]">
              USTED Campus Clinic Portal
            </p>
            <h1 className="font-display mt-1.5 text-2xl sm:text-3xl font-bold tracking-tight text-[#191919] dark:text-stone-50">
              Sign in to your account
            </h1>
            <p className="mt-2 text-sm text-[#191919]/65 dark:text-stone-400">
              Enter your USTED health portal credentials to access your role workspace.
            </p>

            <AnimatePresence>
              {serverError && (
                <motion.div
                  role="alert"
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.18, ease: CLINICAL_EASE }}
                  className="mt-5 p-3.5 rounded-lg border border-[#8c003b]/30 dark:border-rose-500/40 bg-[#8c003b]/[0.05] dark:bg-rose-950/40 text-sm text-[#8c003b] dark:text-rose-300 font-medium"
                >
                  {serverError}
                </motion.div>
              )}
            </AnimatePresence>

            <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-5" noValidate>
              <div>
                <label
                  htmlFor="login-email"
                  className="block text-sm font-medium text-[#191919] dark:text-stone-200"
                >
                  Email Address
                </label>
                <input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  {...register('email', { required: 'Email address is required.' })}
                  className="mt-1.5 w-full px-3.5 py-2.5 text-sm rounded-md border border-[#191919]/20 dark:border-stone-700 bg-white dark:bg-stone-950 text-[#191919] dark:text-stone-100 placeholder:text-[#191919]/40 dark:placeholder:text-stone-500 focus:border-[#8c003b] dark:focus:border-[#ffc712] focus:ring-2 focus:ring-[#8c003b]/15 focus:outline-none transition-all duration-150"
                  placeholder="name@usted.edu.gh"
                />
                {errors.email && (
                  <p className="mt-1.5 text-xs text-[#8c003b] dark:text-rose-400 font-medium">
                    {errors.email.message}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="block text-sm font-medium text-[#191919] dark:text-stone-200"
                >
                  Password
                </label>
                <div className="relative mt-1.5">
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    {...register('password', { required: 'Password is required.' })}
                    className="w-full px-3.5 py-2.5 pr-10 text-sm rounded-md border border-[#191919]/20 dark:border-stone-700 bg-white dark:bg-stone-950 text-[#191919] dark:text-stone-100 placeholder:text-[#191919]/40 dark:placeholder:text-stone-500 focus:border-[#8c003b] dark:focus:border-[#ffc712] focus:ring-2 focus:ring-[#8c003b]/15 focus:outline-none transition-all duration-150"
                    placeholder="Enter your password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#191919]/50 dark:text-stone-400 hover:text-[#191919] dark:hover:text-white transition-colors"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {errors.password && (
                  <p className="mt-1.5 text-xs text-[#8c003b] dark:text-rose-400 font-medium">
                    {errors.password.message}
                  </p>
                )}
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-2.5 px-4 min-h-[44px] text-sm font-semibold text-white bg-[#8c003b] hover:bg-[#730030] active:scale-[0.98] rounded-md transition-all duration-150 disabled:opacity-50"
              >
                {isSubmitting ? 'Signing In...' : 'Sign In'}
              </button>
            </form>
          </div>

          <p className="mt-7 pt-5 border-t border-[#191919]/10 dark:border-stone-800 text-xs text-[#191919]/65 dark:text-stone-400">
            New student or staff member?{' '}
            <Link
              to="/register"
              className="font-semibold text-[#8c003b] dark:text-[#ffc712] hover:underline"
            >
              Create a patient account
            </Link>
          </p>
        </motion.div>

        {/* Quick Role Access Panel */}
        <Tilt3DCard maxTiltDeg={3} className="lg:col-span-6 flex min-w-0">
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: 0.07, ease: CLINICAL_EASE }}
            className="w-full rounded-xl bg-gradient-to-br from-[#8c003b] via-[#780033] to-[#5c0026] text-white p-6 sm:p-8 lg:p-9 flex flex-col justify-between min-w-0 shadow-[0_14px_34px_-18px_rgba(92,0,38,0.55)]"
          >
            <div>
              <p className="text-xs font-semibold text-[#ffc712]">Connected Live Demo Accounts</p>
              <h2 className="mt-1.5 text-xl font-bold text-white">Quick Demo Access</h2>
              <p className="mt-2 text-xs text-white/80 leading-relaxed">
                All five roles share the same live USTED clinic database and sync automatically. Open
                different roles in separate tabs to watch check-ins, consultations, prescriptions, and
                alerts update in real time.
              </p>

              <div className="mt-5 divide-y divide-white/15 border-t border-b border-white/15">
                {DEMO_ACCOUNTS.map((acct) => {
                  const isSelected = selectedDemoEmail === acct.email;
                  return (
                    <div
                      key={acct.email}
                      className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 transition-colors hover:bg-white/[0.04] -mx-2 px-2 rounded-md"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-white truncate">
                          {acct.role} · <span className="font-normal text-white/85">{acct.name}</span>
                        </p>
                        <p className="text-xs font-mono text-white/70 truncate mt-0.5">{acct.email}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => fillDemoAccount(acct.email)}
                        className={`w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2 sm:py-1.5 rounded-md text-xs font-semibold active:scale-[0.97] transition-all duration-150 whitespace-nowrap shrink-0 ${
                          isSelected
                            ? 'bg-white text-[#8c003b]'
                            : 'text-[#191919] bg-[#dd9933] hover:bg-[#ffc712]'
                        }`}
                      >
                        {isSelected && <Check className="w-3.5 h-3.5 shrink-0" />}
                        <span>{isSelected ? 'Filled' : 'Use Account'}</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            <p className="mt-6 text-[11px] text-white/70">
              USTED Directorate of University Health Services · Kumasi &amp; Asante-Mampong
            </p>
          </motion.div>
        </Tilt3DCard>
      </main>
    </div>
  );
}
