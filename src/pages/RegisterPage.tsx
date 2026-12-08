import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { AnimatePresence, motion } from 'motion/react';
import { useAuth } from '../context/AuthContext';
import { ThemeToggle } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';
import { extractApiError } from '../services/api';
import { BrandMark } from '../components/BrandMark';
import { CLINICAL_EASE } from '../components/MotionPrimitives';

interface RegisterFormValues {
  legalName: string;
  preferredName: string;
  email: string;
  password: string;
  dateOfBirth: string;
  gender: 'Male' | 'Female' | 'Other' | 'Prefer not to say';
  phone: string;
  campusId: string;
  category: 'STUDENT' | 'STAFF';
  address: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  bloodGroup: string;
  allergies: string;
}

const inputCls =
  'mt-1.5 w-full px-3.5 py-2.5 text-sm rounded-md border border-[#191919]/20 dark:border-stone-700 bg-white dark:bg-stone-950 text-[#191919] dark:text-stone-100 placeholder:text-[#191919]/40 dark:placeholder:text-stone-500 focus:border-[#8c003b] dark:focus:border-[#ffc712] focus:ring-2 focus:ring-[#8c003b]/15 focus:outline-none transition-colors';

export function RegisterPage() {
  const { registerPatient } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterFormValues>({
    defaultValues: {
      gender: 'Female',
      category: 'STUDENT',
      bloodGroup: '',
      allergies: '',
    },
  });

  const onSubmit = async (values: RegisterFormValues) => {
    setServerError(null);
    try {
      await registerPatient(values);
      toast.success('Patient record created. Welcome to USTED Health Services.', 'Registered');
      navigate('/patient', { replace: true });
    } catch (err) {
      const msg = extractApiError(err, 'Registration failed. Please check all fields.');
      setServerError(msg);
      toast.error(msg, 'Registration failed');
    }
  };

  return (
    <div className="min-h-screen bg-[#f7f6f4] dark:bg-stone-950 text-[#191919] dark:text-stone-100 flex flex-col transition-colors duration-200">
      <header className="border-b border-[#191919]/10 dark:border-stone-800 bg-white dark:bg-stone-900">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <Link
            to="/"
            className="inline-flex items-center gap-2.5 text-sm sm:text-base font-bold tracking-tight text-[#8c003b] dark:text-[#ffc712] whitespace-nowrap shrink-0"
          >
            <BrandMark variant="maroon" className="w-10 h-10 shrink-0" />
            <span>USTED Health Services</span>
          </Link>
          <div className="flex items-center gap-3 shrink-0">
            <ThemeToggle />
            <Link
              to="/login"
              className="nav-underline text-xs sm:text-sm font-semibold text-[#8c003b] dark:text-[#ffc712] whitespace-nowrap shrink-0"
            >
              <span className="hidden sm:inline">Already registered? </span>Sign In
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-[860px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.36, ease: CLINICAL_EASE }}
        >
          <p className="text-xs font-semibold text-[#8c003b] dark:text-[#ffc712]">
            USTED Kumasi (Tanoso) &amp; Asante-Mampong Campuses
          </p>
          <h1 className="font-display mt-1.5 text-2xl sm:text-3xl font-bold tracking-tight text-[#191919] dark:text-stone-50">
            Patient Portal Registration
          </h1>
          <p className="mt-2 text-sm text-[#191919]/65 dark:text-stone-400 max-w-2xl">
            Register with your USTED Student or Staff ID and Ghanaian mobile number to receive a
            unique Patient Number and book clinic appointments online.
          </p>
        </motion.div>

        <AnimatePresence>
          {serverError && (
            <motion.div
              role="alert"
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.18, ease: CLINICAL_EASE }}
              className="mt-5 p-4 rounded-lg border border-[#8c003b]/30 dark:border-rose-500/40 bg-[#8c003b]/[0.05] dark:bg-rose-950/40 text-sm text-[#8c003b] dark:text-rose-300 font-medium"
            >
              {serverError}
            </motion.div>
          )}
        </AnimatePresence>

        <motion.form
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.42, delay: 0.06, ease: CLINICAL_EASE }}
          onSubmit={handleSubmit(onSubmit)}
          className="mt-7 rounded-xl border border-[#191919]/10 dark:border-stone-800 bg-white dark:bg-stone-900 shadow-[0_1px_3px_rgba(25,25,25,0.04)] p-5 sm:p-8 space-y-8"
          noValidate
        >
          {/* Section 1: Identity & Account */}
          <fieldset className="space-y-4">
            <legend className="text-sm font-bold text-[#191919] dark:text-stone-100 pb-2 border-b border-[#191919]/10 dark:border-stone-800 w-full">
              1. Account Credentials &amp; Personal Identity
            </legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-5 pt-1">
              <div className="min-w-0">
                <label htmlFor="reg-legalName" className="block text-sm font-medium text-[#191919] dark:text-stone-200">
                  Legal Full Name *
                </label>
                <input
                  id="reg-legalName"
                  type="text"
                  {...register('legalName', { required: 'Legal name is required.' })}
                  className={inputCls}
                  placeholder="e.g., Akosua Frimpong"
                />
                {errors.legalName && (
                  <p className="mt-1 text-xs font-medium text-[#8c003b]">
                    {errors.legalName.message}
                  </p>
                )}
              </div>

              <div className="min-w-0">
                <label
                  htmlFor="reg-preferredName"
                  className="block text-sm font-medium text-[#191919] dark:text-stone-200"
                >
                  Preferred Name
                </label>
                <input
                  id="reg-preferredName"
                  type="text"
                  {...register('preferredName')}
                  className={inputCls}
                  placeholder="Optional"
                />
              </div>

              <div className="min-w-0">
                <label htmlFor="reg-email" className="block text-sm font-medium text-[#191919] dark:text-stone-200">
                  University Email *
                </label>
                <input
                  id="reg-email"
                  type="email"
                  {...register('email', { required: 'Email address is required.' })}
                  className={inputCls}
                  placeholder="name@st.usted.edu.gh"
                />
                {errors.email && (
                  <p className="mt-1 text-xs font-medium text-[#8c003b]">{errors.email.message}</p>
                )}
              </div>

              <div className="min-w-0">
                <label htmlFor="reg-password" className="block text-sm font-medium text-[#191919] dark:text-stone-200">
                  Password (min. 8 characters) *
                </label>
                <input
                  id="reg-password"
                  type="password"
                  {...register('password', {
                    required: 'Password is required.',
                    minLength: { value: 8, message: 'Minimum 8 characters.' },
                  })}
                  className={inputCls}
                />
                {errors.password && (
                  <p className="mt-1 text-xs font-medium text-[#8c003b]">
                    {errors.password.message}
                  </p>
                )}
              </div>

              <div className="min-w-0">
                <label htmlFor="reg-dob" className="block text-sm font-medium text-[#191919] dark:text-stone-200">
                  Date of Birth *
                </label>
                <input
                  id="reg-dob"
                  type="date"
                  {...register('dateOfBirth', { required: 'Date of birth is required.' })}
                  className={inputCls}
                />
                {errors.dateOfBirth && (
                  <p className="mt-1 text-xs font-medium text-[#8c003b]">
                    {errors.dateOfBirth.message}
                  </p>
                )}
              </div>

              <div className="min-w-0">
                <label htmlFor="reg-gender" className="block text-sm font-medium text-[#191919] dark:text-stone-200">
                  Gender *
                </label>
                <select id="reg-gender" {...register('gender')} className={inputCls}>
                  <option value="Female">Female</option>
                  <option value="Male">Male</option>
                  <option value="Other">Other</option>
                  <option value="Prefer not to say">Prefer not to say</option>
                </select>
              </div>
            </div>
          </fieldset>

          {/* Section 2: USTED Affiliation & Contact */}
          <fieldset className="space-y-4">
            <legend className="text-sm font-bold text-[#191919] dark:text-stone-100 pb-2 border-b border-[#191919]/10 dark:border-stone-800 w-full">
              2. USTED Campus Affiliation &amp; Contact
            </legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-5 pt-1">
              <div className="min-w-0">
                <label htmlFor="reg-campusId" className="block text-sm font-medium text-[#191919] dark:text-stone-200">
                  USTED Student / Staff ID *
                </label>
                <input
                  id="reg-campusId"
                  type="text"
                  {...register('campusId', { required: 'Campus ID is required.' })}
                  className={`${inputCls} font-mono`}
                  placeholder="e.g., USTED-52110402"
                />
                {errors.campusId && (
                  <p className="mt-1 text-xs font-medium text-[#8c003b]">
                    {errors.campusId.message}
                  </p>
                )}
              </div>

              <div className="min-w-0">
                <label htmlFor="reg-category" className="block text-sm font-medium text-[#191919] dark:text-stone-200">
                  Patient Category *
                </label>
                <select id="reg-category" {...register('category')} className={inputCls}>
                  <option value="STUDENT">Student</option>
                  <option value="STAFF">University Staff</option>
                </select>
              </div>

              <div className="min-w-0">
                <label htmlFor="reg-phone" className="block text-sm font-medium text-[#191919] dark:text-stone-200">
                  Ghanaian Mobile Number *
                </label>
                <input
                  id="reg-phone"
                  type="tel"
                  {...register('phone', { required: 'Phone number is required.' })}
                  className={`${inputCls} font-mono`}
                  placeholder="0241234567 or +233241234567"
                />
                {errors.phone && (
                  <p className="mt-1 text-xs font-medium text-[#8c003b]">{errors.phone.message}</p>
                )}
              </div>

              <div className="min-w-0">
                <label htmlFor="reg-address" className="block text-sm font-medium text-[#191919] dark:text-stone-200">
                  Hall / Campus Address *
                </label>
                <input
                  id="reg-address"
                  type="text"
                  {...register('address', { required: 'Address is required.' })}
                  className={inputCls}
                  placeholder="e.g., Autonomy Hall, Tanoso Campus, Kumasi"
                />
                {errors.address && (
                  <p className="mt-1 text-xs font-medium text-[#8c003b]">
                    {errors.address.message}
                  </p>
                )}
              </div>
            </div>
          </fieldset>

          {/* Section 3: Emergency & Clinical Baseline */}
          <fieldset className="space-y-4">
            <legend className="text-sm font-bold text-[#191919] dark:text-stone-100 pb-2 border-b border-[#191919]/10 dark:border-stone-800 w-full">
              3. Emergency Contact &amp; Clinical Baseline
            </legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-5 pt-1">
              <div className="min-w-0">
                <label htmlFor="reg-em-name" className="block text-sm font-medium text-[#191919] dark:text-stone-200">
                  Emergency Contact Name *
                </label>
                <input
                  id="reg-em-name"
                  type="text"
                  {...register('emergencyContactName', {
                    required: 'Emergency contact name is required.',
                  })}
                  className={inputCls}
                  placeholder="Full name and relationship"
                />
                {errors.emergencyContactName && (
                  <p className="mt-1 text-xs font-medium text-[#8c003b]">
                    {errors.emergencyContactName.message}
                  </p>
                )}
              </div>

              <div className="min-w-0">
                <label htmlFor="reg-em-phone" className="block text-sm font-medium text-[#191919] dark:text-stone-200">
                  Emergency Contact Phone *
                </label>
                <input
                  id="reg-em-phone"
                  type="tel"
                  {...register('emergencyContactPhone', {
                    required: 'Emergency contact phone is required.',
                  })}
                  className={`${inputCls} font-mono`}
                  placeholder="0201234567"
                />
                {errors.emergencyContactPhone && (
                  <p className="mt-1 text-xs font-medium text-[#8c003b]">
                    {errors.emergencyContactPhone.message}
                  </p>
                )}
              </div>

              <div className="min-w-0">
                <label htmlFor="reg-blood" className="block text-sm font-medium text-[#191919] dark:text-stone-200">
                  Blood Group (Optional)
                </label>
                <input
                  id="reg-blood"
                  type="text"
                  {...register('bloodGroup')}
                  className={inputCls}
                  placeholder="e.g., O+, A-, B+"
                />
              </div>

              <div className="min-w-0">
                <label htmlFor="reg-allergies" className="block text-sm font-medium text-[#191919] dark:text-stone-200">
                  Known Allergies (Optional)
                </label>
                <input
                  id="reg-allergies"
                  type="text"
                  {...register('allergies')}
                  className={inputCls}
                  placeholder="e.g., Penicillin or None"
                />
              </div>
            </div>
          </fieldset>

          <div className="pt-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-t border-[#191919]/10 dark:border-stone-800">
            <p className="text-xs text-[#191919]/65 dark:text-stone-400">
              Enter a valid Ghanaian mobile number to receive appointment and pharmacy SMS updates.
            </p>
            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full sm:w-auto px-6 py-2.5 min-h-[44px] text-sm font-semibold text-white bg-[#8c003b] hover:bg-[#730030] active:scale-[0.98] rounded-md transition-all duration-150 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {isSubmitting ? 'Creating Record...' : 'Complete Registration'}
            </button>
          </div>
        </motion.form>
      </main>
    </div>
  );
}
