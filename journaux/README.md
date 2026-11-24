Déposez ici les fichiers LibreOffice Writer nommés uniquement par numéro : `1.odt`, `2.odt`, `3.odt`, etc.

Le lecteur détecte automatiquement les fichiers `.odt` dans ce dossier via l’API GitHub. `liste.json` sert de solution de secours si l’API est indisponible ; dans ce cas, ajoutez les numéros concernés dans son tableau `editions`, par exemple :

```json
{
  "editions": [1, 2, 3]
}
```
