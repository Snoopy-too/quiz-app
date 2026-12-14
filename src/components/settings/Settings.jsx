import React, { useState, useEffect } from "react";
import { supabase } from "../../supabaseClient";
import { User, Lock, Camera, Save } from "lucide-react";
import { useTranslation } from "react-i18next";
import AvatarThumbnail from "./AvatarThumbnail";
import { sanitizeHttpsUrl } from "../../utils/sanitize";

const AVATAR_CATEGORIES = [
  { id: "all", label: "All" },
  { id: "cozy-animals", label: "Cozy Animals" },
  { id: "campus-vibes", label: "Campus Vibes" },
  { id: "japan-pop", label: "Japan Pop" },
  { id: "mythic-fun", label: "Mythic & Fun" },
  { id: "retro-lofi", label: "Retro & Lo-Fi" },
  { id: "big-smile", label: "Smiles" },
  { id: "croodles", label: "Doodles" },
  { id: "miniavs", label: "Minis" },
  { id: "shapes", label: "Shapes" },
  { id: "open-peeps", label: "Peeps" },
  { id: "notionists", label: "Notionists" },
  { id: "bottts", label: "Robots" },
  { id: "adventurer", label: "Adventurer" },
  { id: "pixel-art", label: "Pixel Art" },
  { id: "avataaars", label: "Avataaars" },
  { id: "personas", label: "Personas" },
  { id: "lorelei", label: "Lorelei" },
  { id: "micah", label: "Micah" },
  { id: "fun-emoji", label: "Emoji" },
  { id: "thumbs", label: "Thumbs" },
  { id: "big-ears", label: "Big Ears" },
];

// Custom bundled WebP avatars + 80 default avatars using DiceBear API
const DEFAULT_AVATARS = [
  // cozy-animals (bundled custom WebP)
  "/avatars/cozy-animals/capybara-onsen.webp",
  "/avatars/cozy-animals/shiba-shades.webp",
  "/avatars/cozy-animals/coffee-cat.webp",
  "/avatars/cozy-animals/hoodie-frog.webp",
  "/avatars/cozy-animals/snack-raccoon.webp",
  "/avatars/cozy-animals/pirate-duck.webp",
  // campus-vibes (bundled custom WebP)
  "/avatars/campus-vibes/hachimaki-onigiri.webp",
  "/avatars/campus-vibes/ramen-shades.webp",
  "/avatars/campus-vibes/matcha-boba.webp",
  "/avatars/campus-vibes/sleepy-owl.webp",
  "/avatars/campus-vibes/low-battery-bot.webp",
  "/avatars/campus-vibes/lofi-ghost.webp",
  // japan-pop (bundled custom WebP)
  "/avatars/japan-pop/lucky-cat.webp",
  "/avatars/japan-pop/smirk-daruma.webp",
  "/avatars/japan-pop/happy-taiyaki.webp",
  "/avatars/japan-pop/dango-trio.webp",
  "/avatars/japan-pop/kitsune-spirit.webp",
  "/avatars/japan-pop/shiba-baker.webp",
  // mythic-fun (bundled custom WebP)
  "/avatars/mythic-fun/sleepy-dragon.webp",
  "/avatars/mythic-fun/wizard-slime.webp",
  "/avatars/mythic-fun/king-penguin.webp",
  "/avatars/mythic-fun/alien-sipper.webp",
  "/avatars/mythic-fun/ninja-cat.webp",
  "/avatars/mythic-fun/knight-hamster.webp",
  // retro-lofi (bundled custom WebP)
  "/avatars/retro-lofi/cassette-tape.webp",
  "/avatars/retro-lofi/handheld-console.webp",
  "/avatars/retro-lofi/crt-cat.webp",
  "/avatars/retro-lofi/vinyl-dj.webp",
  "/avatars/retro-lofi/astro-helmet.webp",
  "/avatars/retro-lofi/pixel-wizard.webp",
  // avataaars (1-5)
  "https://api.dicebear.com/7.x/avataaars/svg?seed=Avatar1",
  "https://api.dicebear.com/7.x/avataaars/svg?seed=Avatar2",
  "https://api.dicebear.com/7.x/avataaars/svg?seed=Avatar3",
  "https://api.dicebear.com/7.x/avataaars/svg?seed=Avatar4",
  "https://api.dicebear.com/7.x/avataaars/svg?seed=Avatar5",
  // lorelei (6-10)
  "https://api.dicebear.com/7.x/lorelei/svg?seed=Avatar6",
  "https://api.dicebear.com/7.x/lorelei/svg?seed=Avatar7",
  "https://api.dicebear.com/7.x/lorelei/svg?seed=Avatar8",
  "https://api.dicebear.com/7.x/lorelei/svg?seed=Avatar9",
  "https://api.dicebear.com/7.x/lorelei/svg?seed=Avatar10",
  // personas (11-15)
  "https://api.dicebear.com/7.x/personas/svg?seed=Avatar11",
  "https://api.dicebear.com/7.x/personas/svg?seed=Avatar12",
  "https://api.dicebear.com/7.x/personas/svg?seed=Avatar13",
  "https://api.dicebear.com/7.x/personas/svg?seed=Avatar14",
  "https://api.dicebear.com/7.x/personas/svg?seed=Avatar15",
  // pixel-art (16-20)
  "https://api.dicebear.com/7.x/pixel-art/svg?seed=Avatar16",
  "https://api.dicebear.com/7.x/pixel-art/svg?seed=Avatar17",
  "https://api.dicebear.com/7.x/pixel-art/svg?seed=Avatar18",
  "https://api.dicebear.com/7.x/pixel-art/svg?seed=Avatar19",
  "https://api.dicebear.com/7.x/pixel-art/svg?seed=Avatar20",
  // big-ears (21-25)
  "https://api.dicebear.com/7.x/big-ears/svg?seed=Avatar21",
  "https://api.dicebear.com/7.x/big-ears/svg?seed=Avatar22",
  "https://api.dicebear.com/7.x/big-ears/svg?seed=Avatar23",
  "https://api.dicebear.com/7.x/big-ears/svg?seed=Avatar24",
  "https://api.dicebear.com/7.x/big-ears/svg?seed=Avatar25",
  // bottts (26-30)
  "https://api.dicebear.com/7.x/bottts/svg?seed=Avatar26",
  "https://api.dicebear.com/7.x/bottts/svg?seed=Avatar27",
  "https://api.dicebear.com/7.x/bottts/svg?seed=Avatar28",
  "https://api.dicebear.com/7.x/bottts/svg?seed=Avatar29",
  "https://api.dicebear.com/7.x/bottts/svg?seed=Avatar30",
  // adventurer (31-35)
  "https://api.dicebear.com/7.x/adventurer/svg?seed=Avatar31",
  "https://api.dicebear.com/7.x/adventurer/svg?seed=Avatar32",
  "https://api.dicebear.com/7.x/adventurer/svg?seed=Avatar33",
  "https://api.dicebear.com/7.x/adventurer/svg?seed=Avatar34",
  "https://api.dicebear.com/7.x/adventurer/svg?seed=Avatar35",
  // fun-emoji (36-40)
  "https://api.dicebear.com/7.x/fun-emoji/svg?seed=Avatar36",
  "https://api.dicebear.com/7.x/fun-emoji/svg?seed=Avatar37",
  "https://api.dicebear.com/7.x/fun-emoji/svg?seed=Avatar38",
  "https://api.dicebear.com/7.x/fun-emoji/svg?seed=Avatar39",
  "https://api.dicebear.com/7.x/fun-emoji/svg?seed=Avatar40",
  // micah (41-45)
  "https://api.dicebear.com/7.x/micah/svg?seed=Avatar41",
  "https://api.dicebear.com/7.x/micah/svg?seed=Avatar42",
  "https://api.dicebear.com/7.x/micah/svg?seed=Avatar43",
  "https://api.dicebear.com/7.x/micah/svg?seed=Avatar44",
  "https://api.dicebear.com/7.x/micah/svg?seed=Avatar45",
  // notionists (46-50)
  "https://api.dicebear.com/7.x/notionists/svg?seed=Avatar46",
  "https://api.dicebear.com/7.x/notionists/svg?seed=Avatar47",
  "https://api.dicebear.com/7.x/notionists/svg?seed=Avatar48",
  "https://api.dicebear.com/7.x/notionists/svg?seed=Avatar49",
  "https://api.dicebear.com/7.x/notionists/svg?seed=Avatar50",
  // open-peeps (51-55)
  "https://api.dicebear.com/7.x/open-peeps/svg?seed=Avatar51",
  "https://api.dicebear.com/7.x/open-peeps/svg?seed=Avatar52",
  "https://api.dicebear.com/7.x/open-peeps/svg?seed=Avatar53",
  "https://api.dicebear.com/7.x/open-peeps/svg?seed=Avatar54",
  "https://api.dicebear.com/7.x/open-peeps/svg?seed=Avatar55",
  // thumbs (56-60)
  "https://api.dicebear.com/7.x/thumbs/svg?seed=Avatar56",
  "https://api.dicebear.com/7.x/thumbs/svg?seed=Avatar57",
  "https://api.dicebear.com/7.x/thumbs/svg?seed=Avatar58",
  "https://api.dicebear.com/7.x/thumbs/svg?seed=Avatar59",
  "https://api.dicebear.com/7.x/thumbs/svg?seed=Avatar60",
  // big-smile (61-65)
  "https://api.dicebear.com/7.x/big-smile/svg?seed=Avatar61",
  "https://api.dicebear.com/7.x/big-smile/svg?seed=Avatar62",
  "https://api.dicebear.com/7.x/big-smile/svg?seed=Avatar63",
  "https://api.dicebear.com/7.x/big-smile/svg?seed=Avatar64",
  "https://api.dicebear.com/7.x/big-smile/svg?seed=Avatar65",
  // croodles (66-70)
  "https://api.dicebear.com/7.x/croodles/svg?seed=Avatar66",
  "https://api.dicebear.com/7.x/croodles/svg?seed=Avatar67",
  "https://api.dicebear.com/7.x/croodles/svg?seed=Avatar68",
  "https://api.dicebear.com/7.x/croodles/svg?seed=Avatar69",
  "https://api.dicebear.com/7.x/croodles/svg?seed=Avatar70",
  // miniavs (71-75)
  "https://api.dicebear.com/7.x/miniavs/svg?seed=Avatar71",
  "https://api.dicebear.com/7.x/miniavs/svg?seed=Avatar72",
  "https://api.dicebear.com/7.x/miniavs/svg?seed=Avatar73",
  "https://api.dicebear.com/7.x/miniavs/svg?seed=Avatar74",
  "https://api.dicebear.com/7.x/miniavs/svg?seed=Avatar75",
  // shapes (76-80)
  "https://api.dicebear.com/7.x/shapes/svg?seed=Avatar76",
  "https://api.dicebear.com/7.x/shapes/svg?seed=Avatar77",
  "https://api.dicebear.com/7.x/shapes/svg?seed=Avatar78",
  "https://api.dicebear.com/7.x/shapes/svg?seed=Avatar79",
  "https://api.dicebear.com/7.x/shapes/svg?seed=Avatar80"
];

const sanitizeAvatarUrl = (rawUrl) => {
  if (typeof rawUrl !== "string") return "";
  const trimmed = rawUrl.trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("/avatars/") && !trimmed.includes("..")) {
    return sanitizeHttpsUrl(trimmed, { allowRelative: true });
  }
  return sanitizeHttpsUrl(trimmed);
};

export default function Settings({ appState, setAppState }) {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState("profile");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState({ type: "", text: "" });
  const [isGoogleUser, setIsGoogleUser] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState("all");

  const currentUser = appState.currentUser;
  const buildProfileForm = (user) => ({
    name: user?.name || "",
    email: user?.email || "",
    avatar_url: user?.avatar_url || ""
  });

  // Profile form
  const [profileForm, setProfileForm] = useState(() => buildProfileForm(currentUser));

  // Re-sync the form when the signed-in user object changes
  // (React's documented "adjust state while rendering" pattern; avoids an extra effect pass).
  const [syncedUser, setSyncedUser] = useState(currentUser);
  if (syncedUser !== currentUser) {
    setSyncedUser(currentUser);
    setProfileForm(buildProfileForm(currentUser));
  }

  // Password form
  const [passwordForm, setPasswordForm] = useState({
    currentPassword: "",
    newPassword: "",
    confirmPassword: ""
  });

  const currentUserId = currentUser?.id;
  useEffect(() => {
    let cancelled = false;

    // Check if user authenticated with Google
    const checkAuthProvider = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (user && !cancelled) {
        // Check if user has a Google provider
        const hasGoogleProvider = user.app_metadata?.provider === 'google' ||
                                   user.app_metadata?.providers?.includes('google');
        setIsGoogleUser(Boolean(hasGoogleProvider));
      }
    };

    checkAuthProvider();
    return () => {
      cancelled = true;
    };
  }, [currentUserId]);

  const handleUpdateProfile = async (e) => {
    e.preventDefault();
    setLoading(true);
    setMessage({ type: "", text: "" });

    try {
      const rawAvatarUrl = (profileForm.avatar_url || "").trim();
      let safeAvatarUrl = "";
      if (rawAvatarUrl) {
        safeAvatarUrl = sanitizeAvatarUrl(rawAvatarUrl);
        if (!safeAvatarUrl) {
          setMessage({
            type: "error",
            text: t("settings.invalidAvatarUrl", "Please enter a valid HTTPS avatar URL.")
          });
          return;
        }
      }

      const { error } = await supabase
        .from("users")
        .update({
          name: profileForm.name,
          avatar_url: safeAvatarUrl
        })
        .eq("id", appState.currentUser.id);

      if (error) throw error;

      // Update app state
      setAppState((prev) => ({
        ...prev,
        currentUser: {
          ...prev.currentUser,
          name: profileForm.name,
          avatar_url: safeAvatarUrl
        }
      }));

      setProfileForm((prev) => ({ ...prev, avatar_url: safeAvatarUrl }));
      setMessage({ type: "success", text: t("settings.profileUpdated") });
    } catch (error) {
      setMessage({ type: "error", text: error.message });
    } finally {
      setLoading(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setLoading(true);
    setMessage({ type: "", text: "" });

    if (!passwordForm.currentPassword) {
      setMessage({
        type: "error",
        text: t("settings.currentPasswordRequired", "Please enter your current password.")
      });
      setLoading(false);
      return;
    }

    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      setMessage({ type: "error", text: t("settings.passwordsDoNotMatch") });
      setLoading(false);
      return;
    }

    if (passwordForm.newPassword.length < 8) {
      setMessage({
        type: "error",
        text: t("settings.passwordMinLength", "Password must be at least 8 characters!")
      });
      setLoading(false);
      return;
    }

    try {
      if (!appState.currentUser?.email) {
        throw new Error(t("settings.unableToVerifyEmail", "Unable to verify account email."));
      }

      const { error: verifyError } = await supabase.auth.signInWithPassword({
        email: appState.currentUser.email,
        password: passwordForm.currentPassword
      });

      if (verifyError) {
        throw new Error(t("settings.invalidCurrentPassword", "Current password is incorrect."));
      }

      // Update password in Supabase Auth
      const { error } = await supabase.auth.updateUser({
        password: passwordForm.newPassword
      });

      if (error) throw error;

      setMessage({ type: "success", text: t("settings.passwordChanged") });
      setPasswordForm({ currentPassword: "", newPassword: "", confirmPassword: "" });
    } catch (error) {
      setMessage({ type: "error", text: error.message });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-canvas">
      <div className="w-full">
        <nav className="bg-white shadow-sm border-b border-gray-200 px-4 md:px-6 py-3 md:py-4">
          <h1 className="text-xl md:text-2xl font-bold text-blue-700">{t("settings.settings")}</h1>
        </nav>

        <div className="container mx-auto p-4 md:p-6 max-w-4xl">
          {/* Tabs */}
          <div className="bg-white rounded-lg shadow-md mb-4 md:mb-6">
            <div className="flex border-b">
              <button
                onClick={() => setActiveTab("profile")}
                className={`${isGoogleUser ? 'w-full' : 'flex-1'} px-3 md:px-6 py-3 md:py-4 text-center text-sm md:text-base font-medium transition-colors ${
                  activeTab === "profile"
                    ? "text-blue-700 border-b-2 border-blue-700"
                    : "text-gray-600 hover:text-blue-700"
                }`}
              >
                <User className="inline-block mr-1 md:mr-2" size={18} />
                <span>{t("settings.profile")}</span>
              </button>
              {!isGoogleUser && (
                <button
                  onClick={() => setActiveTab("password")}
                  className={`flex-1 px-3 md:px-6 py-3 md:py-4 text-center text-sm md:text-base font-medium transition-colors ${
                    activeTab === "password"
                      ? "text-blue-700 border-b-2 border-blue-700"
                      : "text-gray-600 hover:text-blue-700"
                  }`}
                >
                  <Lock className="inline-block mr-1 md:mr-2" size={18} />
                  <span>{t("settings.password")}</span>
                </button>
              )}
            </div>

            {/* Messages */}
            {message.text && (
              <div className={`mx-4 md:mx-6 mt-4 md:mt-6 p-3 md:p-4 rounded-lg text-sm md:text-base ${
                message.type === "success" ? "bg-green-50 text-green-800" : "bg-red-50 text-red-800"
              }`}>
                {message.text}
              </div>
            )}

            {/* Profile Tab */}
            {activeTab === "profile" && (
              <form onSubmit={handleUpdateProfile} className="p-4 md:p-6 space-y-4 md:space-y-6">
                {isGoogleUser && (
                  <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
                    <p className="text-sm text-blue-800">
                      <strong>{t("common.note")}:</strong>{" "}
                      {t("settings.googleAuthNote")}
                    </p>
                  </div>
                )}

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    {t("settings.name")}
                  </label>
                  <input
                    type="text"
                    required
                    placeholder={t("settings.namePlaceholder")}
                    title={t("settings.name")}
                    value={profileForm.name}
                    onChange={(e) => setProfileForm({ ...profileForm, name: e.target.value })}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-cyan-500 focus:border-transparent"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    {t("settings.email")}
                  </label>
                  <input
                    type="email"
                    readOnly
                    disabled
                    placeholder="your.email@example.com"
                    title={t("settings.email")}
                    value={profileForm.email}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg bg-gray-100 text-gray-600 cursor-not-allowed"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-2">
                    <p className="block text-sm font-medium text-gray-700">
                      <Camera className="inline-block mr-2" size={18} />
                      {t("settings.selectAvatar")}
                    </p>
                    <span className="text-xs text-gray-500">
                      {t("settings.avatarsAvailable", {
                        count:
                          selectedCategory === "all"
                            ? DEFAULT_AVATARS.length
                            : DEFAULT_AVATARS.filter((a) => a.includes(`/${selectedCategory}/`)).length,
                      })}
                    </span>
                  </div>

                  {/* Category Filter Pills */}
                  <div className="flex gap-1.5 overflow-x-auto pb-2 mb-3 scrollbar-thin">
                    {AVATAR_CATEGORIES.map((cat) => {
                      const isActive = selectedCategory === cat.id;
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => setSelectedCategory(cat.id)}
                          className={`px-3 py-1 text-xs font-medium rounded-full whitespace-nowrap transition-colors ${
                            isActive
                              ? "bg-blue-700 text-white shadow-sm"
                              : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                          }`}
                        >
                          {t(`settings.avatarCategories.${cat.id}`, cat.label)}
                        </button>
                      );
                    })}
                  </div>

                  {/* Avatar Grid */}
                  <div className="grid grid-cols-4 sm:grid-cols-5 md:grid-cols-6 lg:grid-cols-8 gap-2 md:gap-4 mb-4 md:mb-6 p-3 md:p-4 bg-gray-50 rounded-lg max-h-80 overflow-y-auto">
                    {(selectedCategory === "all"
                      ? DEFAULT_AVATARS
                      : DEFAULT_AVATARS.filter((avatar) => avatar.includes(`/${selectedCategory}/`))
                    ).map((avatar, index) => (
                      <AvatarThumbnail
                        key={avatar}
                        src={avatar}
                        alt={t("settings.avatarOptionAlt", { number: index + 1 })}
                        retryLabel={t("settings.avatarRetry")}
                        isSelected={profileForm.avatar_url === avatar}
                        onClick={() => setProfileForm({ ...profileForm, avatar_url: avatar })}
                      />
                    ))}
                  </div>

                  {/* Custom URL Option */}
                  <div className="border-t pt-4">
                    <label htmlFor="custom-avatar-url" className="block text-sm font-medium text-gray-700 mb-2">
                      {t("settings.customAvatarUrlLabel")}
                    </label>
                    <div className="flex gap-3">
                      <input
                        id="custom-avatar-url"
                        type="text"
                        inputMode="url"
                        placeholder={t("settings.avatarUrlPlaceholder")}
                        value={profileForm.avatar_url}
                        onChange={(e) => setProfileForm({ ...profileForm, avatar_url: e.target.value })}
                        className="flex-1 px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-cyan-500 focus:border-transparent"
                      />
                      {sanitizeAvatarUrl(profileForm.avatar_url) && (
                        <div className="w-10 h-10 rounded-full overflow-hidden border border-gray-300 shrink-0 bg-gray-100 flex items-center justify-center">
                          <img
                            src={sanitizeAvatarUrl(profileForm.avatar_url)}
                            alt={t("settings.avatarPreviewAlt")}
                            className="w-full h-full object-cover"
                            onError={(e) => {
                              e.target.style.display = "none";
                            }}
                            onLoad={(e) => {
                              e.target.style.display = "block";
                            }}
                          />
                        </div>
                      )}
                    </div>
                    <p className="text-sm text-gray-500 mt-1">
                      {t("settings.avatarUrlHelp")}
                    </p>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full bg-blue-700 text-white px-6 py-3 rounded-lg hover:bg-blue-800 disabled:bg-gray-400 disabled:cursor-not-allowed flex items-center justify-center gap-2 transition-colors"
                >
                  <Save size={20} />
                  {loading ? t("settings.saving") : t("settings.saveChanges")}
                </button>
              </form>
            )}

            {/* Password Tab */}
            {activeTab === "password" && (
              <form onSubmit={handleChangePassword} className="p-4 md:p-6 space-y-4 md:space-y-6">
                <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mb-4">
                  <p className="text-sm text-blue-800">
                    <strong>{t("common.note")}:</strong>{" "}
                    {t(
                      "settings.currentPasswordNote",
                      "For your security, verify your current password before setting a new password (minimum 8 characters)."
                    )}
                  </p>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    {t("settings.currentPassword", "Current Password")}
                  </label>
                  <input
                    type="password"
                    required
                    autoComplete="current-password"
                    value={passwordForm.currentPassword}
                    onChange={(e) => setPasswordForm({ ...passwordForm, currentPassword: e.target.value })}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-cyan-500 focus:border-transparent"
                    placeholder={t("settings.currentPasswordPlaceholder", "Enter your current password")}
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    {t("settings.newPassword")}
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={passwordForm.newPassword}
                    onChange={(e) => setPasswordForm({ ...passwordForm, newPassword: e.target.value })}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-cyan-500 focus:border-transparent"
                    placeholder={t("settings.newPasswordMin8Placeholder", "At least 8 characters")}
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    {t("settings.confirmNewPassword")}
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={passwordForm.confirmPassword}
                    onChange={(e) => setPasswordForm({ ...passwordForm, confirmPassword: e.target.value })}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-cyan-500 focus:border-transparent"
                    placeholder={t("settings.confirmPasswordPlaceholder")}
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full bg-blue-700 text-white px-6 py-3 rounded-lg hover:bg-blue-800 disabled:bg-gray-400 disabled:cursor-not-allowed flex items-center justify-center gap-2 transition-colors"
                >
                  <Lock size={20} />
                  {loading ? t("settings.updating") : t("settings.changePassword")}
                </button>
              </form>
            )}
          </div>

          {/* Account Info */}
          <div className="bg-white rounded-lg shadow-md p-4 md:p-6">
            <h3 className="text-base md:text-lg font-semibold text-gray-800 mb-3 md:mb-4">{t("settings.accountInformation")}</h3>
            <div className="space-y-3 text-sm">
              <div className="flex justify-between items-center py-2 border-b border-gray-100">
                <span className="text-gray-600">{t("settings.role")}</span>
                <span className="font-medium capitalize text-blue-700">
                  {appState.currentUser?.role
                    ? t(`settings.roles.${appState.currentUser.role}`, appState.currentUser.role)
                    : ""}
                </span>
              </div>
              <div className="flex justify-between items-center py-2 border-b border-gray-100">
                <span className="text-gray-600">{t("settings.accountStatus")}</span>
                <span className={`font-medium px-3 py-1 rounded-full text-xs ${
                  appState.currentUser?.verified && appState.currentUser?.approved
                    ? "bg-green-100 text-green-700"
                    : "bg-yellow-100 text-yellow-700"
                }`}>
                  {appState.currentUser?.verified && appState.currentUser?.approved
                    ? t("settings.active")
                    : t("settings.pendingApproval")}
                </span>
              </div>
              {appState.currentUser?.student_id && (
                <div className="flex justify-between items-center py-2">
                  <span className="text-gray-600">{t("settings.studentId")}</span>
                  <span className="font-medium text-gray-800">{appState.currentUser.student_id}</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
