{{- define "app.selector" -}}
app.kubernetes.io/instance: {{ .root.Release.Name }}
app.kubernetes.io/component: {{ .name }}
{{- end }}

{{- define "app.labels" -}}
{{ include "app.selector" . }}
app.kubernetes.io/name: {{ .root.Chart.Name }}
app.kubernetes.io/managed-by: {{ .root.Release.Service }}
{{- end }}

{{- define "app.isPollingBot" -}}
{{- if and (eq .name "bot") (not .root.Values.env.TELEGRAM_WEBHOOK_URL) }}true{{ end }}
{{- end }}

{{/* What all pods share. */}}
{{- define "app.pod" -}}
automountServiceAccountToken: false
enableServiceLinks: false
{{- with .root.Values.image.pullSecrets }}
imagePullSecrets:
  {{- range . }}
  - name: {{ . }}
  {{- end }}
{{- end }}
securityContext:
  runAsNonRoot: true
  seccompProfile:
    type: RuntimeDefault
volumes:
  - name: tmp
    emptyDir: {}
{{- end }}

{{/* What all containers share. Only the backend gets the configuration and the Secret. */}}
{{- define "app.container" -}}
{{- $values := .root.Values -}}
image: "{{ $values.image.repository }}/{{ .app.image }}:{{ required "image.tag is required" $values.image.tag }}"
imagePullPolicy: {{ $values.image.pullPolicy }}
{{- with .app.args }}
args: {{ toJson . }}
{{- end }}
{{- if eq .app.image "backend" }}
env:
  {{- $_ := required "env.PUBLIC_URL is required" $values.env.PUBLIC_URL }}
  {{- $_ := required "env.MAIL_FROM is required" $values.env.MAIL_FROM }}
  {{- range $key, $value := $values.env }}
  - name: {{ $key }}
    value: {{ $value | toString | quote }}
  {{- end }}
envFrom:
  - secretRef:
      name: {{ required "existingSecret is required" $values.existingSecret }}
{{- else }}
env:
  - name: API_UPSTREAM
    value: {{ .root.Release.Name }}-api:{{ $values.apps.api.port }}
{{- end }}
securityContext:
  allowPrivilegeEscalation: false
  readOnlyRootFilesystem: true
  capabilities:
    drop: [ALL]
volumeMounts:
  - name: tmp
    mountPath: /tmp
resources:
  {{- toYaml .app.resources | nindent 2 }}
{{- end }}
