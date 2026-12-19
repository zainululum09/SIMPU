import React, { useEffect, useState } from 'react';
import { CheckCircle2, Image as ImageIcon, Layers, Save, School, Trash2, Upload } from 'lucide-react';
import type { KopMode } from '../../shared/types';
import { api, fileToBase64, SchoolSettingWithImages } from '../api';

interface SchoolSettingsViewProps {
  school: SchoolSettingWithImages;
  onRefresh: () => Promise<void>;
}

export const SchoolSettingsView: React.FC<SchoolSettingsViewProps> = ({ school, onRefresh }) => {
  const [namaSekolah, setNamaSekolah] = useState(school.nama_sekolah);
  const [alamat, setAlamat] = useState(school.alamat);
  const [npsn, setNpsn] = useState(school.npsn);
  const [namaKepsek, setNamaKepsek] = useState(school.nama_kepsek);
  const [nipKepsek, setNipKepsek] = useState(school.nip_kepsek);
  const [nuptkKepsek, setNuptkKepsek] = useState(school.nuptk_kepsek ?? '');
  const [lokasiPengesahan, setLokasiPengesahan] = useState(school.lokasi_pengesahan ?? '');
  const [tanggalPengesahan, setTanggalPengesahan] = useState(school.tanggal_pengesahan ?? '');
  const [kodeProvinsi, setKodeProvinsi] = useState(school.kode_provinsi ?? '02');
  const [kodeKabupaten, setKodeKabupaten] = useState(school.kode_kabupaten ?? '13');
  const [kodeSekolah, setKodeSekolah] = useState(school.kode_sekolah ?? '0207');
  const [kopMode, setKopMode] = useState<KopMode>(school.kop_mode ?? 'otomatis');
  const [saving, setSaving] = useState(false);
  const [busyUpload, setBusyUpload] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setNamaSekolah(school.nama_sekolah);
    setAlamat(school.alamat);
    setNpsn(school.npsn);
    setNamaKepsek(school.nama_kepsek);
    setNipKepsek(school.nip_kepsek);
    setNuptkKepsek(school.nuptk_kepsek ?? '');
    setKopMode(school.kop_mode ?? 'otomatis');
    setLokasiPengesahan(school.lokasi_pengesahan ?? '');
    setTanggalPengesahan(school.tanggal_pengesahan ?? '');
    setKodeProvinsi(school.kode_provinsi ?? '02');
    setKodeKabupaten(school.kode_kabupaten ?? '13');
    setKodeSekolah(school.kode_sekolah ?? '0207');
  }, [
    school.nama_sekolah,
    school.alamat,
    school.npsn,
    school.nama_kepsek,
    school.nip_kepsek,
    school.nuptk_kepsek,
    school.kop_mode,
    school.lokasi_pengesahan,
    school.tanggal_pengesahan,
    school.kode_provinsi,
    school.kode_kabupaten,
    school.kode_sekolah,
  ]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg(null);
    setErrorMsg(null);
    try {
      await api.updateSchoolSettings({
        nama_sekolah: namaSekolah,
        alamat,
        npsn,
        kop_mode: kopMode,
        nama_kepsek: namaKepsek,
        nip_kepsek: nipKepsek.trim(),
        nuptk_kepsek: nuptkKepsek.trim(),
        lokasi_pengesahan: lokasiPengesahan.trim(),
        tanggal_pengesahan: tanggalPengesahan,
        kode_provinsi: kodeProvinsi.trim() || '02',
        kode_kabupaten: kodeKabupaten.trim() || '13',
        kode_sekolah: kodeSekolah.trim() || '0207',
      });
      await onRefresh();
      setSavedMsg('Profil sekolah berhasil disimpan dan langsung dipakai pada Kop Kartu Peserta & PDF.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal menyimpan pengaturan sekolah.');
    } finally {
      setSaving(false);
    }
  };

  const handleSwitchKopMode = async (mode: KopMode) => {
    setKopMode(mode);
    setSavedMsg(null);
    setErrorMsg(null);
    try {
      await api.updateSchoolSettings({ kop_mode: mode });
      await onRefresh();
      setSavedMsg(
        mode === 'utuh'
          ? 'Mode Kop Utuh diaktifkan. Dokumen akan menggunakan gambar kop sekolah lengkap.'
          : 'Mode Kop Otomatis diaktifkan. Dokumen akan menggunakan Logo + Nama Sekolah, Alamat, dan NPSN.'
      );
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal mengubah mode kop.');
    }
  };

  const handleImageUpload = async (
    kind: 'logo' | 'logo_kiri' | 'ttd' | 'kop_utuh',
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusyUpload(kind);
    setSavedMsg(null);
    setErrorMsg(null);
    try {
      const base64 = await fileToBase64(file);
      await api.uploadSchoolImage(kind, file.name, base64);
      await onRefresh();
      if (kind === 'kop_utuh') {
        setSavedMsg('Gambar Kop Utuh berhasil diunggah dan langsung diaktifkan pada dokumen cetak.');
      } else if (kind === 'logo_kiri') {
        setSavedMsg('Logo Kiri (Tut Wuri / Dinas) untuk Kartu ASAJ berhasil diperbarui.');
      } else {
        setSavedMsg(`${kind === 'logo' ? 'Logo sekolah' : 'Tanda tangan Kepala Sekolah'} berhasil diperbarui.`);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal mengunggah gambar.');
    } finally {
      setBusyUpload(null);
    }
  };

  const handleDeleteImage = async (kind: 'logo' | 'logo_kiri' | 'ttd' | 'kop_utuh') => {
    setBusyUpload(kind);
    setSavedMsg(null);
    setErrorMsg(null);
    try {
      await api.deleteSchoolImage(kind);
      await onRefresh();
      setSavedMsg(
        kind === 'kop_utuh'
          ? 'Gambar Kop Utuh dihapus. Mode otomatis dikembalikan ke Logo + Teks.'
          : kind === 'logo_kiri'
          ? 'Logo Kiri (Tut Wuri / Dinas) berhasil dihapus.'
          : `${kind === 'logo' ? 'Logo sekolah' : 'Tanda tangan Kepala Sekolah'} berhasil dihapus.`
      );
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal menghapus gambar.');
    } finally {
      setBusyUpload(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">Pengaturan Kop &amp; Tanda Tangan Sekolah</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Panitia dapat menggunakan Kop Otomatis (Logo + Identitas Teks) atau mengunggah Gambar Kop Utuh sekolah.
        </p>
      </div>

      {savedMsg && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{savedMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
          {errorMsg}
        </div>
      )}

      {/* Pilihan Mode Kop Dokumen & Upload Kop Utuh */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-700 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <ImageIcon className="h-5 w-5 text-indigo-600" />
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">Format Kop Surat Dokumen &amp; Kartu Peserta</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Berlaku pada Kartu Peserta, Daftar Nama Peserta, dan Daftar Hadir Ruangan.
              </p>
            </div>
          </div>

          <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => handleSwitchKopMode('otomatis')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                kopMode === 'otomatis'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'bg-slate-200/70 text-slate-700 hover:bg-slate-200 hover:text-slate-900'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              Logo + Nama Sekolah (Otomatis)
            </button>
            <button
              type="button"
              onClick={() => handleSwitchKopMode('utuh')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                kopMode === 'utuh'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'bg-slate-200/70 text-slate-700 hover:bg-slate-200 hover:text-slate-900'
              }`}
            >
              <ImageIcon className="h-3.5 w-3.5" />
              Upload Kop Utuh (Full Gambar)
            </button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="space-y-2 lg:col-span-5">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Upload Kop Sekolah Utuh (PNG / JPG)</h3>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Unggah 1 gambar kop surat utuh yang sudah memuat logo, nama yayasan/dinas, nama sekolah, alamat, nomor kontak, dan atribut akreditasi. Disarankan rasio lebar sekitar 6:1 sampai 8:1 (minimal lebar 1200 px) agar hasil cetak tajam.
            </p>
            {kopMode === 'utuh' && !school.kopUtuhDataUrl && (
              <p className="text-xs font-medium text-amber-700">
                Mode Kop Utuh sedang dipilih, namun gambar kop belum diunggah. Dokumen sementara menggunakan Kop Otomatis hingga gambar diunggah.
              </p>
            )}
            <div className="flex flex-wrap items-center gap-2 pt-2">
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 whitespace-nowrap shrink-0">
                <Upload className="h-4 w-4" />
                {busyUpload === 'kop_utuh' ? 'Mengunggah...' : school.kopUtuhDataUrl ? 'Ganti Kop Utuh' : 'Unggah Kop Utuh'}
                <input
                  type="file"
                  accept="image/png,image/jpeg"
                  disabled={busyUpload !== null}
                  onChange={(e) => handleImageUpload('kop_utuh', e)}
                  className="hidden"
                />
              </label>
              {school.kopUtuhDataUrl && (
                <button
                  type="button"
                  disabled={busyUpload !== null}
                  onClick={() => handleDeleteImage('kop_utuh')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Hapus Kop
                </button>
              )}
            </div>
          </div>

          <div className="lg:col-span-7">
            <div className="flex min-h-[96px] w-full items-center justify-center rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/70">
              {school.kopUtuhDataUrl ? (
                <img
                  src={school.kopUtuhDataUrl}
                  alt="Pratinjau Kop Sekolah Utuh"
                  referrerPolicy="no-referrer"
                  className="max-h-24 w-full object-contain"
                />
              ) : (
                <span className="text-xs text-slate-400">
                  Belum ada gambar kop utuh yang diunggah (opsional)
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <form onSubmit={handleSave} className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-7 dark:border-slate-700 dark:bg-slate-900">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
            <School className="h-5 w-5 text-indigo-600" />
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">Identitas Sekolah &amp; Kepala Sekolah</h2>
          </div>

          <div className="mt-4 space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">Nama Sekolah</label>
              <input
                type="text"
                value={namaSekolah}
                onChange={(e) => setNamaSekolah(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700"
                required
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">Alamat Lengkap</label>
              <input
                type="text"
                value={alamat}
                onChange={(e) => setAlamat(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">NPSN</label>
              <input
                type="text"
                value={npsn}
                onChange={(e) => setNpsn(e.target.value)}
                className="mt-1 w-full max-w-xs rounded-lg border border-slate-300 px-3 py-2 font-mono tabular-nums text-sm dark:border-slate-700"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">Nama Kepala Sekolah</label>
              <input
                type="text"
                value={namaKepsek}
                onChange={(e) => setNamaKepsek(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">NIP Kepala Sekolah</label>
                <input
                  type="text"
                  value={nipKepsek}
                  onChange={(e) => setNipKepsek(e.target.value)}
                  placeholder="Kosongkan jika tidak memiliki NIP"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono tabular-nums text-sm dark:border-slate-700"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">NUPTK Kepala Sekolah</label>
                <input
                  type="text"
                  value={nuptkKepsek}
                  onChange={(e) => setNuptkKepsek(e.target.value)}
                  placeholder="Contoh: 5760762663200022"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono tabular-nums text-sm dark:border-slate-700"
                />
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  Jika NIP kosong, dokumen pengesahan otomatis menggunakan NUPTK.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                  Lokasi Pengesahan Kartu
                </label>
                <input
                  type="text"
                  value={lokasiPengesahan}
                  onChange={(e) => setLokasiPengesahan(e.target.value)}
                  placeholder="Contoh: Bandung / Kab. Garut"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                  Tanggal Pengesahan Kartu
                </label>
                <input
                  type="date"
                  value={tanggalPengesahan}
                  onChange={(e) => setTanggalPengesahan(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700"
                />
              </div>
            </div>

            <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-4 text-slate-900 dark:text-slate-100">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold text-indigo-950">Kode Penomoran Peserta ASAJ</div>
                <span className="rounded border border-indigo-200 bg-white px-2 py-0.5 font-mono-num text-xs font-bold text-indigo-700 dark:bg-slate-900">
                  Contoh: {kodeProvinsi || '02'}-{kodeKabupaten || '13'}-{kodeSekolah || '0207'}-001-8
                </span>
              </div>
              <div className="mt-2.5 grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Kode Provinsi</label>
                  <input
                    type="text"
                    value={kodeProvinsi}
                    onChange={(e) => setKodeProvinsi(e.target.value)}
                    placeholder="02"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono-num text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Kode Kab/Kota</label>
                  <input
                    type="text"
                    value={kodeKabupaten}
                    onChange={(e) => setKodeKabupaten(e.target.value)}
                    placeholder="13"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono-num text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Kode Sekolah</label>
                  <input
                    type="text"
                    value={kodeSekolah}
                    onChange={(e) => setKodeSekolah(e.target.value)}
                    placeholder="0207"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono-num text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              {saving ? 'Menyimpan...' : 'Simpan Pengaturan Sekolah'}
            </button>
          </div>
        </form>

        {/* Upload Logo & TTD */}
        <div className="space-y-5 lg:col-span-5">
          <div className="rounded-xl border border-slate-200 bg-white p-6 text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Logo Sekolah (PNG / JPG)</h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Digunakan saat mode Kop Otomatis aktif. Disarankan format PNG latar transparan.
            </p>
            <div className="mt-4 flex items-center gap-4">
              <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 p-2 dark:border-slate-700 dark:bg-slate-800/70">
                {school.logoDataUrl ? (
                  <img
                    src={school.logoDataUrl}
                    alt="Logo"
                    referrerPolicy="no-referrer"
                    className="max-h-full max-w-full object-contain"
                  />
                ) : (
                  <span className="text-xs text-slate-400">Belum ada</span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 whitespace-nowrap shrink-0">
                  <Upload className="h-4 w-4" />
                  {busyUpload === 'logo' ? 'Mengunggah...' : 'Unggah Logo'}
                  <input
                    type="file"
                    accept="image/png,image/jpeg"
                    disabled={busyUpload !== null}
                    onChange={(e) => handleImageUpload('logo', e)}
                    className="hidden"
                  />
                </label>
                {school.logoDataUrl && (
                  <button
                    type="button"
                    disabled={busyUpload !== null}
                    onClick={() => handleDeleteImage('logo')}
                    className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Hapus
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-6 text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Logo Kiri Kartu ASAJ / Tut Wuri (PNG / JPG)</h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Ditampilkan di pojok kiri atas Kartu Peserta &amp; Nomor Meja ASAJ (misal Logo Tut Wuri Handayani atau Dinas).
            </p>
            <div className="mt-4 flex items-center gap-4">
              <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 p-2 dark:border-slate-700 dark:bg-slate-800/70">
                {school.logoKiriDataUrl ? (
                  <img
                    src={school.logoKiriDataUrl}
                    alt="Logo Kiri ASAJ"
                    referrerPolicy="no-referrer"
                    className="max-h-full max-w-full object-contain"
                  />
                ) : (
                  <span className="text-center text-[11px] text-slate-400">Opsional</span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 whitespace-nowrap shrink-0">
                  <Upload className="h-4 w-4" />
                  {busyUpload === 'logo_kiri' ? 'Mengunggah...' : 'Unggah Logo Kiri'}
                  <input
                    type="file"
                    accept="image/png,image/jpeg"
                    disabled={busyUpload !== null}
                    onChange={(e) => handleImageUpload('logo_kiri', e)}
                    className="hidden"
                  />
                </label>
                {school.logoKiriDataUrl && (
                  <button
                    type="button"
                    disabled={busyUpload !== null}
                    onClick={() => handleDeleteImage('logo_kiri')}
                    className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Hapus
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-6 text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Tanda Tangan Kepala Sekolah (PNG / JPG)</h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Unggah gambar tanda tangan Kepala Sekolah (disarankan format PNG latar transparan) untuk ditampilkan pada kartu peserta.
            </p>
            <div className="mt-4 flex items-center gap-4">
              <div className="flex h-20 w-36 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 p-2 dark:border-slate-700 dark:bg-slate-800/70">
                {school.ttdDataUrl ? (
                  <img
                    src={school.ttdDataUrl}
                    alt="TTD Kepsek"
                    referrerPolicy="no-referrer"
                    className="max-h-full max-w-full object-contain"
                  />
                ) : (
                  <span className="text-xs text-slate-400">Belum ada</span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 whitespace-nowrap shrink-0">
                  <Upload className="h-4 w-4" />
                  {busyUpload === 'ttd' ? 'Mengunggah...' : 'Unggah TTD'}
                  <input
                    type="file"
                    accept="image/png,image/jpeg"
                    disabled={busyUpload !== null}
                    onChange={(e) => handleImageUpload('ttd', e)}
                    className="hidden"
                  />
                </label>
                {school.ttdDataUrl && (
                  <button
                    type="button"
                    disabled={busyUpload !== null}
                    onClick={() => handleDeleteImage('ttd')}
                    className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Hapus
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
