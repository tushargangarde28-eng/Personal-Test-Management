import React, { useEffect, useState } from 'react';
import { ImagePlus, Trash2, Loader2 } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';

interface QuestionImageUploaderProps {
  imagePath: string | null;
  onChange: (path: string | null) => void;
}

export function QuestionImageUploader({ imagePath, onChange }: QuestionImageUploaderProps) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [uploading, setUploading] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (!imagePath) {
      setPreviewUrl(null);
      return;
    }
    supabase.storage
      .from('question-images')
      .createSignedUrl(imagePath, 3600)
      .then(({ data }) => {
        if (active && data?.signedUrl) {
          setPreviewUrl(data.signedUrl);
        }
      });
    return () => {
      active = false;
    };
  }, [imagePath]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;

    const allowed = ['image/jpeg', 'image/png', 'image/webp'];
    if (!allowed.includes(file.type)) {
      showToast('Invalid image format', 'Please select a JPG, PNG, or WebP image.', 'error');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      showToast('File too large', 'Question diagram must be 5 MB or less.', 'error');
      return;
    }

    setUploading(true);
    const ext = file.name.split('.').pop()?.toLowerCase() || 'png';
    const path = `${user.id}/${crypto.randomUUID()}.${ext}`;
    const { error } = await supabase.storage.from('question-images').upload(path, file, {
      contentType: file.type,
      upsert: false,
    });
    setUploading(false);

    if (error) {
      showToast('Upload failed', error.message, 'error');
      return;
    }

    onChange(path);
    showToast('Diagram attached', 'Question image uploaded securely.', 'success');
  };

  return (
    <div className="space-y-2">
      {previewUrl ? (
        <div className="relative inline-block rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden bg-slate-50 dark:bg-slate-950 p-2">
          <img src={previewUrl} alt="Question diagram" className="max-h-44 rounded-lg object-contain" />
          <button
            type="button"
            onClick={() => onChange(null)}
            className="absolute top-3 right-3 rounded-lg bg-rose-600 p-1.5 text-white shadow-sm hover:bg-rose-700"
            title="Remove diagram"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : (
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:border-indigo-500 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors">
          {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />}
          <span>{uploading ? 'Uploading diagram...' : 'Attach Diagram / Image (Optional)'}</span>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={handleFileChange}
            disabled={uploading}
            className="hidden"
          />
        </label>
      )}
    </div>
  );
}
