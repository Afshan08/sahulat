import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  BadgeCheck,
  CheckCircle2,
  FileText,
  Loader2,
  Upload,
} from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/context/AuthContext';
import {
  getMyProviderProfileApi,
  getServicesApi,
  submitProviderApplicationApi,
  type ProviderProfile,
  type ServiceItem,
} from '@/lib/api';

export function ProviderWorkspace({
  onApplicationUpdated,
}: {
  onApplicationUpdated?: () => void;
}) {
  const { user } = useAuth();

  const [services, setServices] = useState<ServiceItem[]>([]);
  const [profile, setProfile] = useState<ProviderProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [providerName, setProviderName] = useState(user?.name || '');
  const [serviceId, setServiceId] = useState('');
  const [areasServed, setAreasServed] = useState('');
  const [yearsExperience, setYearsExperience] = useState('2');
  const [contactPhone, setContactPhone] = useState(user?.phone || '');
  const [contactEmail, setContactEmail] = useState(user?.email || '');
  const [description, setDescription] = useState('');
  const [files, setFiles] = useState<FileList | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [svcRes, profRes] = await Promise.all([
        getServicesApi(),
        getMyProviderProfileApi(),
      ]);
      setServices(svcRes.services);
      const existing = profRes.provider;
      setProfile(existing);

      if (existing) {
        setProviderName(existing.providerName);
        setServiceId(
          typeof existing.serviceId === 'object'
            ? existing.serviceId._id
            : existing.serviceId
        );
        setAreasServed(existing.areasServed.join(', '));
        setYearsExperience(String(existing.yearsExperience));
        setContactPhone(existing.contactPhone);
        setContactEmail(existing.contactEmail);
        setDescription(existing.description);
      } else if (svcRes.services.length > 0 && !serviceId) {
        setServiceId(svcRes.services[0]._id);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to load provider profile.'
      );
    } finally {
      setLoading(false);
    }
  }, [serviceId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!serviceId) {
      setError('Please select a service category.');
      return;
    }

    const formData = new FormData();
    formData.append('providerName', providerName);
    formData.append('serviceId', serviceId);
    formData.append('areasServed', areasServed);
    formData.append('yearsExperience', yearsExperience);
    formData.append('contactPhone', contactPhone);
    formData.append('contactEmail', contactEmail);
    formData.append('description', description);

    if (files) {
      Array.from(files).forEach((file) => {
        formData.append('documents', file);
      });
    }

    setSubmitting(true);
    try {
      const res = await submitProviderApplicationApi(formData);
      setProfile(res.provider);
      setSuccess(res.message);
      setFiles(null);
      onApplicationUpdated?.();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to submit application.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <Card>
        <CardContent className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading provider onboarding status...
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {profile && (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="flex items-center gap-2 text-base">
                  Provider Verification Status
                  {profile.verificationStatus === 'Verified' && (
                    <Badge className="gap-1 bg-emerald-600 text-white hover:bg-emerald-600">
                      <BadgeCheck className="h-3.5 w-3.5" />
                      Verified
                    </Badge>
                  )}
                  {profile.verificationStatus === 'Pending' && (
                    <Badge variant="secondary">Pending Review</Badge>
                  )}
                  {profile.verificationStatus === 'Rejected' && (
                    <Badge variant="destructive">Rejected</Badge>
                  )}
                </CardTitle>
                <CardDescription>
                  {profile.verificationStatus === 'Verified'
                    ? 'Your profile is live and visible to customers on Sahulat.'
                    : profile.verificationStatus === 'Pending'
                    ? 'An administrator will review your documents shortly.'
                    : 'Please review the feedback below and resubmit your application.'}
                </CardDescription>
              </div>
            </div>
          </CardHeader>

          <CardContent className="space-y-3 text-sm">
            {profile.verificationStatus === 'Rejected' &&
              profile.rejectionReason && (
                <Alert variant="destructive">
                  <AlertCircle className="h-4 w-4" />
                  <AlertDescription>
                    Rejection reason: {profile.rejectionReason}
                  </AlertDescription>
                </Alert>
              )}

            {profile.documents.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-medium text-muted-foreground">
                  Uploaded Verification Documents ({profile.documents.length})
                </p>
                <div className="flex flex-wrap gap-2">
                  {profile.documents.map((doc) => (
                    <a
                      key={doc.publicId}
                      href={doc.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-md border bg-zinc-50 px-3 py-1.5 text-xs font-medium hover:bg-zinc-100"
                    >
                      <FileText className="h-3.5 w-3.5 text-muted-foreground" />
                      {doc.originalName}
                    </a>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            {profile
              ? 'Update / Resubmit Provider Application'
              : 'Submit Provider Onboarding Application'}
          </CardTitle>
          <CardDescription>
            Upload ID or trade certificates (JPEG, PNG, WEBP, or PDF, up to 5MB each)
          </CardDescription>
        </CardHeader>

        <form onSubmit={handleSubmit}>
          <CardContent className="space-y-4">
            {error && (
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            {success && (
              <Alert>
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                <AlertDescription>{success}</AlertDescription>
              </Alert>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="prov-name">Business / Provider Name</Label>
                <Input
                  id="prov-name"
                  required
                  value={providerName}
                  onChange={(e) => setProviderName(e.target.value)}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="prov-service">Primary Service</Label>
                <select
                  id="prov-service"
                  className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                  value={serviceId}
                  onChange={(e) => setServiceId(e.target.value)}
                  required
                >
                  {services.map((s) => (
                    <option key={s._id} value={s._id}>
                      {s.category} — {s.serviceName}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="prov-areas">Areas Served (comma-separated)</Label>
                <Input
                  id="prov-areas"
                  placeholder="DHA Phase 6, Clifton, Gulshan-e-Iqbal"
                  required
                  value={areasServed}
                  onChange={(e) => setAreasServed(e.target.value)}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="prov-exp">Years of Experience</Label>
                <Input
                  id="prov-exp"
                  type="number"
                  min={0}
                  max={60}
                  required
                  value={yearsExperience}
                  onChange={(e) => setYearsExperience(e.target.value)}
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="prov-phone">Contact Phone</Label>
                <Input
                  id="prov-phone"
                  placeholder="+92-300-1234567"
                  required
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="prov-email">Contact Email</Label>
                <Input
                  id="prov-email"
                  type="email"
                  required
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="prov-desc">Experience &amp; Service Description</Label>
              <textarea
                id="prov-desc"
                rows={3}
                required
                minLength={10}
                placeholder="Describe your tools, certifications, and expertise..."
                className="flex w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="prov-docs">
                Verification Documents {profile?.documents.length ? '(optional to add more)' : '(required)'}
              </Label>
              <Input
                id="prov-docs"
                type="file"
                multiple
                accept=".jpg,.jpeg,.png,.webp,.pdf"
                onChange={(e) => setFiles(e.target.files)}
              />
            </div>

            <Button type="submit" disabled={submitting}>
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Uploading &amp; submitting...
                </>
              ) : (
                <>
                  <Upload className="h-4 w-4" />
                  {profile ? 'Resubmit Application' : 'Submit Application'}
                </>
              )}
            </Button>
          </CardContent>
        </form>
      </Card>
    </div>
  );
}
