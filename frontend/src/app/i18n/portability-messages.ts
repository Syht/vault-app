export const portabilityEn = {
  'portability.title': 'Backup and portability',
  'portability.import': 'Import a .vault file',
  'portability.date': 'Exported {date}',
  'portability.counts': '{works} works · {entries} library entries · {covers} covers',
  'portability.empty_installation': 'Import this backup into Vault?',
  'portability.matching_profiles': 'Changes missing from this file will be lost.',
  'portability.overlapping_profiles':
    'Only some profiles match. The backup will replace all current data, including profiles absent from the file.',
  'portability.disjoint_profiles':
    'These profiles belong to a different Vault installation. Continue only if you intend to replace all current data.',
  'portability.recovery':
    'Restore this backup into a new database and keep the previous database files on this device.',
  'portability.recoveryTitle': 'Recover your Vault data',
  'portability.recoveryHelp':
    'Vault could not open the active database. You can restore a verified backup and keep the existing files.',
  'portability.recovered': 'Recovery complete. Close and reopen Vault to use the restored data.',
  'portability.typeConfirmation': 'Type VAULT to confirm',
  'portability.restore': 'Restore',
  'portability.local': 'Local backups',
  'portability.total': '{size} used',
  'portability.noBackups': 'No local backups yet.',
  'portability.create': 'Create a backup',
  'portability.manual': 'Manual',
  'portability.daily': 'Daily',
  'portability.safety': 'Safety',
  'portability.dailyEnabled': 'Daily backups',
  'portability.lastDaily': 'Latest daily backup · {date}',
  'portability.dailyFailed': 'Vault could not complete its latest daily backup.',
  'portability.retention': 'Daily backups to keep',
  'portability.export': 'Export a .vault file',
  'portability.exportHelp': 'A .vault file contains personal data and is unencrypted.',
  'portability.exported': 'The backup was exported.',
  'portability.inspect': 'Inspect',
  'portability.remove': 'Delete',
  'portability.removeQuestion': 'Delete this backup permanently?',
  'portability.removeSafetyQuestion': 'Delete this safety backup permanently?',
  'portability.invalid': 'The backup is damaged, incomplete, or invalid.',
  'portability.incompatible': 'This backup format is incompatible with this version of Vault.',
  'portability.changed': 'The destination changed or the preview expired. Select the backup again.',
  'portability.failed':
    'Vault could not complete the operation. Check storage access and available space.',
} as const;

export const portabilityFr = {
  'portability.title': 'Sauvegardes et portabilité',
  'portability.import': 'Importer un fichier .vault',
  'portability.date': 'Exporté le {date}',
  'portability.counts': '{works} œuvres · {entries} entrées de bibliothèque · {covers} couvertures',
  'portability.empty_installation': 'Importer cette sauvegarde dans Vault ?',
  'portability.matching_profiles': 'Les changements absents de ce fichier seront perdus.',
  'portability.overlapping_profiles':
    'Seuls certains profils correspondent. La sauvegarde remplacera toutes les données actuelles, y compris les profils absents du fichier.',
  'portability.disjoint_profiles':
    'Ces profils proviennent d’une autre installation de Vault. Poursuivez uniquement si vous souhaitez remplacer toutes les données actuelles.',
  'portability.recovery':
    'Restaurez cette sauvegarde dans une nouvelle base et conservez les anciens fichiers sur cet appareil.',
  'portability.recoveryTitle': 'Récupérer vos données Vault',
  'portability.recoveryHelp':
    'Vault n’a pas pu ouvrir la base active. Vous pouvez restaurer une sauvegarde vérifiée et conserver les fichiers existants.',
  'portability.recovered':
    'Récupération terminée. Fermez puis rouvrez Vault pour retrouver les données restaurées.',
  'portability.typeConfirmation': 'Saisissez VAULT pour confirmer',
  'portability.restore': 'Restaurer',
  'portability.local': 'Sauvegardes locales',
  'portability.total': '{size} utilisés',
  'portability.noBackups': 'Aucune sauvegarde locale pour le moment.',
  'portability.create': 'Créer une sauvegarde',
  'portability.manual': 'Manuelle',
  'portability.daily': 'Quotidienne',
  'portability.safety': 'De sécurité',
  'portability.dailyEnabled': 'Sauvegardes quotidiennes',
  'portability.lastDaily': 'Dernière sauvegarde quotidienne · {date}',
  'portability.dailyFailed': 'Vault n’a pas pu terminer sa dernière sauvegarde quotidienne.',
  'portability.retention': 'Sauvegardes quotidiennes à conserver',
  'portability.export': 'Exporter un fichier .vault',
  'portability.exportHelp':
    'Un fichier .vault contient des données personnelles et n’est pas chiffré.',
  'portability.exported': 'La sauvegarde a été exportée.',
  'portability.inspect': 'Consulter',
  'portability.remove': 'Supprimer',
  'portability.removeQuestion': 'Supprimer définitivement cette sauvegarde ?',
  'portability.removeSafetyQuestion': 'Supprimer définitivement cette sauvegarde de sécurité ?',
  'portability.invalid': 'La sauvegarde est endommagée, incomplète ou invalide.',
  'portability.incompatible':
    'Ce format de sauvegarde est incompatible avec cette version de Vault.',
  'portability.changed':
    'La destination a changé ou l’aperçu a expiré. Sélectionnez de nouveau la sauvegarde.',
  'portability.failed':
    'Vault n’a pas pu terminer l’opération. Vérifiez l’accès au stockage et l’espace disponible.',
} as const;
